<?php
/* ดาวน์โหลด Excel (.xlsx) ของรายงานประวัติการขายแยกตามลูกค้า / รายงานขายแยกตามสินค้า
   หนึ่งแถวต่อหนึ่งบรรทัดสินค้าในใบส่งสินค้า (ไม่มีหัวกลุ่ม/ยอดรวม) ใช้กรองหรือทำ Pivot ใน Excel ได้
   สร้างไฟล์ด้วย ZipArchive ที่มากับ PHP ไม่ต้องลงไลบรารีเพิ่ม */
ob_start(); // กันข้อความ/BOM จากไฟล์ที่ include ปนเข้าไปในไฟล์ Excel
include_once(dirname(__FILE__, 3) . '/onload.php');
require_once __DIR__ . '/query.php';

function xlsx_fail($code, $message) {
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['message' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}
function xlsx_col($i) { $s = ''; for ($i++; $i > 0; $i = intdiv($i - 1, 26)) $s = chr(65 + ($i - 1) % 26) . $s; return $s; }
function xlsx_text($ref, $value, $style = 0) {
    $value = preg_replace('/[^\x{9}\x{A}\x{D}\x{20}-\x{D7FF}\x{E000}-\x{FFFD}]/u', '', (string)$value);
    return '<c r="' . $ref . '" t="inlineStr"' . ($style ? ' s="' . $style . '"' : '') . '><is><t xml:space="preserve">'
        . htmlspecialchars($value, ENT_XML1 | ENT_QUOTES, 'UTF-8') . '</t></is></c>';
}
function xlsx_number($ref, $value, $style) { return '<c r="' . $ref . '" s="' . $style . '"><v>' . (0 + $value) . '</v></c>'; }

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') xlsx_fail(405, 'Method not allowed');
    if (!class_exists('ZipArchive')) xlsx_fail(500, 'เซิร์ฟเวอร์ไม่รองรับการสร้างไฟล์ Excel (ไม่มี ZipArchive)');
    $input = json_decode(file_get_contents('php://input'), true);
    $mode = (is_array($input) && ($input['mode'] ?? '') === 'product') ? 'product' : 'customer';
    $conn = (new DbConnect)->connect();
    [$sql, $params] = sales_history_query($conn, $input, $mode);
    $stmt = $conn->prepare($sql);
    $stmt->execute($params);

    /* style: 1 หัวตาราง, 2 วันที่, 3 จำนวน 3 ตำแหน่ง, 4 เงิน 2 ตำแหน่ง */
    $columns = [
        ['วันที่', 'dndate', 'date', 12], ['เลขที่ใบส่งสินค้า', 'dncode', 'text', 16],
        ['รหัสลูกค้า', 'cuscode', 'text', 12], ['ชื่อลูกค้า', 'cusname', 'text', 36],
        ['รหัสสินค้า', 'stcode', 'text', 14], ['ชื่อสินค้า', 'stname', 'text', 36], ['ชื่อสินค้า (อังกฤษ)', 'stnameEN', 'text', 28],
        ['จำนวน', 'qty', 3, 12], ['หน่วย', 'unit', 'text', 8], ['ราคาต่อหน่วย', 'price', 4, 13],
        ['ยอดก่อนส่วนลด', 'line_subtotal', 4, 14], ['ส่วนลด', 'line_discount', 4, 12], ['VAT %', 'vat', 4, 8],
        ['ยอดขายสุทธิ', 'line_net_total', 4, 14], ['เลขที่ใบขาย', 'socode', 'text', 16], ['หมายเหตุ', 'remark', 'text', 40],
    ];
    if ($mode === 'product') { // แยกตามสินค้า: เอาสินค้าขึ้นก่อนลูกค้า ให้ตรงกับรายงานบนจอ
        $columns = array_merge([$columns[0], $columns[1]], array_slice($columns, 4, 3), array_slice($columns, 2, 2), array_slice($columns, 7));
    }
    $last = xlsx_col(count($columns) - 1);
    $sheetPath = tempnam(sys_get_temp_dir(), 'shx');
    $sheet = fopen($sheetPath, 'wb');
    fwrite($sheet, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        . '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>');
    foreach ($columns as $i => $c) fwrite($sheet, '<col min="' . ($i + 1) . '" max="' . ($i + 1) . '" width="' . $c[3] . '" customWidth="1"/>');
    fwrite($sheet, '</cols><sheetData><row r="1">');
    foreach ($columns as $i => $c) fwrite($sheet, xlsx_text(xlsx_col($i) . '1', $c[0], 1));
    fwrite($sheet, '</row>');

    $count = 0; $r = 1;
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        if (++$count > SALES_HISTORY_ROW_LIMIT) { fclose($sheet); unlink($sheetPath); xlsx_fail(422, sales_history_too_many_message()); }
        $r++;
        $xml = '<row r="' . $r . '">';
        foreach ($columns as $i => $c) {
            $ref = xlsx_col($i) . $r; $value = $row[$c[1]];
            if ($value === null || $value === '') continue;
            if ($c[2] === 'date') {
                $d = date_create(substr($value, 0, 10));
                $xml .= $d ? xlsx_number($ref, intdiv($d->getTimestamp() + $d->getOffset(), 86400) + 25569, 2) : xlsx_text($ref, $value);
            } elseif ($c[2] === 'text') $xml .= xlsx_text($ref, $value);
            else $xml .= xlsx_number($ref, is_numeric($value) ? $value : 0, $c[2]);
        }
        fwrite($sheet, $xml . '</row>');
    }
    fwrite($sheet, '</sheetData><autoFilter ref="A1:' . $last . max(1, $r) . '"/></worksheet>');
    fclose($sheet);

    $sheetName = $mode === 'product' ? 'ขายแยกตามสินค้า' : 'ประวัติการขาย';
    $zipPath = tempnam(sys_get_temp_dir(), 'xlx');
    $zip = new ZipArchive();
    if ($zip->open($zipPath, ZipArchive::OVERWRITE) !== true) throw new RuntimeException('cannot create zip');
    $zip->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    $zip->addFromString('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' . $sheetName . '" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'' . $sheetName . '\'!$A$1:$' . $last . '$' . max(1, $r) . '</definedName></definedNames></workbook>');
    $zip->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    $zip->addFromString('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.000"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2EFDA"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/></cellXfs></styleSheet>');
    $zip->addFile($sheetPath, 'xl/worksheets/sheet1.xml');
    $zip->close();
    unlink($sheetPath);

    while (ob_get_level()) ob_end_clean();
    $name = ($mode === 'product' ? 'sales-by-product_' : 'sales-history-customer_') . $params['date_from'] . '.xlsx';
    header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    header('Content-Disposition: attachment; filename="' . $name . '"');
    header('Content-Length: ' . filesize($zipPath));
    header('X-Row-Count: ' . $count);
    readfile($zipPath);
    unlink($zipPath);
} catch (InvalidArgumentException $e) {
    xlsx_fail(422, $e->getMessage());
} catch (Throwable $e) {
    error_log('Sales history export: ' . $e->getMessage());
    xlsx_fail(500, 'สร้างไฟล์ Excel ไม่สำเร็จ กรุณาลองใหม่');
}
