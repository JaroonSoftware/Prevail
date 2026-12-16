<?php
require_once __DIR__.'/../api/deliverynote/customer-transfer.php';

// In-memory PDO result sets only, no schema or data changes.
class TransferFixture extends PDO {
    public array $writes = [];
    public array $scenario = [];
    public function __construct() {
        parent::__construct('sqlite::memory:');
        $this->beginTransaction();
    }
    public function prepare(string $query, array $options = []): PDOStatement|false {
        return new TransferStatement($this, $query);
    }
    public function query(string $query, ?int $fetchMode = null, mixed ...$fetchModeArgs): PDOStatement|false {
        if (str_starts_with($query,'SHOW COLUMNS')) return parent::query(str_contains($query,'packing_weight') ? 'SELECT 1 WHERE 0' : 'SELECT 1');
        throw new RuntimeException($query);
    }
    public function results(string $sql, array $args): PDOStatement {
        $s = $this->scenario;
        $line = "SELECT 11 code, 'IV1' socode,'P1' stcode,'KG' unit,0.001 qty,15 price";
        $empty = 'SELECT 1 WHERE 0';
        if (preg_match('/^(UPDATE|INSERT)/', $sql)) {
            $this->writes[] = [$sql,$args];
            return parent::query($empty);
        }
        $query = match(true) {
            str_contains($sql,'SELECT * FROM dnmaster') => "SELECT 'DN1' dncode,'OLD' cuscode,'2026-12-11' dndate,2 print_count,5 discount_pct,0 updated_date,"
                .$this->quote($s['status'] ?? 'จัดเตรียมสินค้าแล้ว')." doc_status,".$this->quote($s['issue'] ?? 'ยังไม่ตัดสต๊อก')." issue_status",
            str_contains($sql,'SELECT b.blcode') => !empty($s['bill']) ? "SELECT 'BI1' blcode,'รอออกใบเสร็จรับเงิน' doc_status" : $empty,
            str_contains($sql,'SELECT 1 FROM bl_detail') => !empty($s['shared']) ? 'SELECT 1' : $empty,
            str_contains($sql,'SELECT r.recode') => !empty($s['receipt']) ? "SELECT 'RE1' recode,'รอชำระเงิน' doc_status,0 total_paid" : $empty,
            str_contains($sql,'receipt_payment') => !empty($s['paid']) ? 'SELECT 1' : $empty,
            str_contains($sql,'FROM customer WHERE') => !empty($s['inactive']) ? $empty : "SELECT ".$this->quote($args[0])." cuscode,'Customer' cusname",
            str_contains($sql,'FROM dndetail WHERE') => $line." UNION ALL SELECT 12,'IV1','P1','KG',2,15",
            str_contains($sql,'SELECT * FROM somaster') => "SELECT 'OLD' cuscode,'Y' active_status,'รอออกใบวางบิล' doc_status,'2026-12-15' deldate,0 updated_date",
            str_contains($sql,'SELECT m.dncode') => (!empty($s['other']) || (!empty($s['legacy']) && count($args)===1)) ? "SELECT 'DN2' dncode" : $empty,
            str_contains($sql,'FROM sodetail WHERE') => $line,
            str_contains($sql,'FROM catalog_link') => $args['customer']==='NEW' && $args['catalog_date']==='2026-12-15'
                ? "SELECT 'CL1' catalog_code,'P1' stcode,'Kilogram' unit,".($s['price'] ?? 20)." price" : $empty,
            default => throw new RuntimeException($sql),
        };
        return parent::query($query);
    }
}
class TransferStatement extends PDOStatement {
    private PDOStatement $result;
    public function __construct(private TransferFixture $db, private string $sql) {}
    public function execute(?array $params=null): bool {
        $this->result = $this->db->results($this->sql, $params ?? []);
        return true;
    }
    public function fetch(int $mode=PDO::FETCH_DEFAULT, int $orientation=PDO::FETCH_ORI_NEXT, int $offset=0): mixed {
        return $this->result->fetch($mode);
    }
    public function fetchAll(int $mode=PDO::FETCH_DEFAULT, ...$args): array { return $this->result->fetchAll($mode); }
    public function fetchColumn(int $column=0): mixed { return $this->result->fetchColumn($column); }
}
function verifyTransfer($ok, $name) {
    if (!$ok) throw new RuntimeException("FAIL $name");
    echo "PASS $name\n";
}
function transferDenied(callable $action, string $reason) {
    try { $action(); } catch (RuntimeException $e) {
        verifyTransfer(str_contains($e->getMessage(),$reason),$reason);
        return;
    }
    throw new RuntimeException("Expected refusal: $reason");
}
$db = new TransferFixture();
$preview = fn($mode='keep', $customer='NEW') => dn_transfer_plan($db,'DN1',$customer,$mode);
$db->scenario = ['bill'=>true, 'receipt'=>true, 'paid'=>true, 'shared'=>true];
$plan = $preview();
verifyTransfer($plan['blocked'] && $plan['bills'][0] === ['blcode'=>'BI1','shared'=>true,
    'receipts'=>[['recode'=>'RE1','paid'=>true]],'missingReceipt'=>false], 'Linked payment, receipt and shared bill');
$db->scenario = ['bill'=>true,'receipt'=>true];
verifyTransfer($preview()['bills'][0]['receipts'][0]['paid']===false,'Unpaid receipt');
$db->scenario = ['bill'=>true];
verifyTransfer($preview()['blocked'] && !$preview()['bills'][0]['receipts'], 'Bill without receipt');
$db->scenario = ['status'=>'ยกเลิก'];
transferDenied(fn()=>$preview(), 'ถูกยกเลิกแล้ว');
$db->scenario = ['status'=>'ชำระเงินไม่ครบ'];
transferDenied(fn()=>$preview(), 'มีสถานะรับชำระแล้ว');
$db->scenario = ['other'=>true];
transferDenied(fn()=>$preview(), 'DN2');
$db->scenario = ['legacy'=>true];
transferDenied(fn()=>$preview(), 'DN2');
$db->scenario = ['inactive'=>true];
transferDenied(fn()=>$preview(), 'ไม่พบลูกค้า');
$db->scenario = ['issue'=>'ตัดสต๊อกแล้ว'];
transferDenied(fn()=>$preview('catalog'), 'ตัดสต๊อกแล้ว');
transferDenied(fn()=>$preview('keep','OLD'), 'ต่างจากลูกค้าเดิม');
$plan = $preview();
verifyTransfer($plan['printed']===2 && !$db->writes,'Printed documents can be previewed without writes');
dn_transfer_save($db,$plan,$plan['revision'],7);
verifyTransfer(count($db->writes)===3 && $db->writes[0][1]===['NEW',7,'IV1'] && $db->writes[1][1]===['NEW',7,'DN1']
    && $db->writes[2][1]===['DN1','IV1','OLD','NEW','keep',7], 'Issued DN changes both headers and writes history only');
$db->writes = [];
$db->scenario = ['price'=>0];
$zero = $preview('catalog');
transferDenied(fn()=>dn_transfer_save($db,$zero,$zero['revision'],7),'ไม่พบราคาที่ใช้ได้');
$db->scenario = [];
$plan = $preview('catalog');
verifyTransfer(count($plan['lines'])===3 && $plan['lines'][2]['new_price']===20, 'Delivery-date prices and duplicate product lines');
$db->scenario = ['price'=>21];
transferDenied(fn()=>dn_transfer_save($db,$preview('catalog'),$plan['revision'],7),'ราคาเปลี่ยนไป');
verifyTransfer(!$db->writes,'No writes for missing or stale prices');
$db->scenario = [];
dn_transfer_save($db,$preview('catalog'),$plan['revision'],7);
verifyTransfer($db->writes[0][1]===[20,'IV1',11] && $db->writes[2][1]===[20,'DN1',12] &&
    str_contains($db->writes[6][0],'discount_pct') && $db->writes[7][1][4]==='catalog', 'Reprice each line, recalculate discount and record mode');
