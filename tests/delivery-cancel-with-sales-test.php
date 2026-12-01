<?php
require_once __DIR__ . '/../api/deliverynote/cancel-with-sales.php';

// PDO test doubles: no application database access or schema/data changes.
class CancelFixture extends PDO {
    public $scenario;
    public $writes = [];
    private $transaction = true;
    public function __construct(array $scenario = []) { $this->scenario = $scenario; }
    public function inTransaction(): bool { return $this->transaction; }
    public function rollBack(): bool { $this->writes = []; $this->transaction = false; return true; }
    public function prepare(string $query, array $options = []): PDOStatement|false {
        return new CancelStatement($this, $query);
    }
    public function executeQuery(string $sql, array $params): array {
        $s = $this->scenario;
        if (strpos($sql, 'SELECT doc_status FROM dnmaster') === 0) {
            return !empty($s['missing_dn']) ? [] : [['doc_status' => $s['dn_status'] ?? 'รอออกใบวางบิล']];
        }
        if (strpos($sql, 'SELECT b.blcode') === 0) return !empty($s['billed']) ? [['blcode'=>'BI1']] : [];
        if (strpos($sql, 'SELECT socode FROM dndetail') === 0) {
            return array_map(function ($code) { return ['socode'=>$code]; }, $s['sources'] ?? ['IV1','IV1']);
        }
        if (strpos($sql, 'SELECT doc_status FROM somaster') === 0) {
            return ($s['missing_so'] ?? '') === $params['s'] ? [] : [['doc_status'=>$s['so_status'] ?? 'รอออกใบวางบิล']];
        }
        if (strpos($sql, 'SELECT m.dncode') === 0) {
            return ($s['other_dn_for'] ?? '') === $params['s'] ? [['dncode'=>'DN_OTHER']] : [];
        }
        if (strpos($sql, 'UPDATE ') === 0) {
            if (!empty($s['fail_dn_update']) && strpos($sql, 'UPDATE dnmaster') === 0) throw new RuntimeException('Simulated write failure');
            $this->writes[] = [$sql, $params];
            return [];
        }
        throw new RuntimeException('Unexpected query: ' . $sql);
    }
}
class CancelStatement extends PDOStatement {
    private $db;
    private $sql;
    private $rows = [];
    public function __construct(CancelFixture $db, string $sql) { $this->db = $db; $this->sql = $sql; }
    public function execute(?array $params = null): bool { $this->rows = $this->db->executeQuery($this->sql, $params ?? []); return true; }
    public function fetch(int $mode = PDO::FETCH_DEFAULT, int $orientation = PDO::FETCH_ORI_NEXT, int $offset = 0): mixed {
        return array_shift($this->rows) ?? false;
    }
    public function fetchAll(int $mode = PDO::FETCH_DEFAULT, ...$args): array {
        return $mode === PDO::FETCH_COLUMN ? array_column($this->rows, 'socode') : $this->rows;
    }
}
function check($actual, $expected, string $message): void {
    if ($actual !== $expected) throw new RuntimeException($message);
    echo "PASS $message\n";
}
$db = new CancelFixture();
check(cancel_delivery_with_sales($db, 'DN1', 7), ['IV1'], 'Repeated product lines cancel source only once');
check(count($db->writes), 3, 'Updates source status, delivered quantity and DN together');
check(strpos($db->writes[0][0], "active_status = 'N', doc_status = 'ยกเลิก'") !== false, true, 'SO is canceled and inactive');
check($db->writes[0][1], ['u'=>7, 's'=>'IV1'], 'Records user against actual referenced SO');
check($db->writes[2][1], ['u'=>7, 'd'=>'DN1'], 'Records user against requested DN');
$db = new CancelFixture(['sources'=>['IV1','IV2']]);
check(cancel_delivery_with_sales($db, 'LEGACY', 7), ['IV1','IV2'], 'Legacy multiple-source DN cancels all linked SOs');
check(count($db->writes), 5, 'Every source updated once');
foreach ([['missing_dn'=>true], ['billed'=>true], ['dn_status'=>'ชำระเงินครบแล้ว'],
    ['sources'=>[]], ['missing_so'=>'IV1'], ['so_status'=>'ชำระเงินไม่ครบ'],
    ['sources'=>['IV1','IV2'], 'other_dn_for'=>'IV2']] as $scenario) {
    $db = new CancelFixture($scenario);
    try { cancel_delivery_with_sales($db, 'DN1', 7); throw new LogicException('Expected rejection'); }
    catch (RuntimeException $e) { check($db->writes, [], 'Invalid or linked documents rejected before any updates'); }
}
$db = new CancelFixture(['dn_status'=>'ยกเลิก']);
check(cancel_delivery_with_sales($db, 'DN1', 7), [], 'Repeated cancellation is a no-op');
check($db->writes, [], 'Repeated cancellation does not alter audit data');
$db = new CancelFixture(['fail_dn_update'=>true]);
try { cancel_delivery_with_sales($db, 'DN1', 7); throw new LogicException('Expected write failure'); }
catch (RuntimeException $e) { $db->rollBack(); }
check($db->writes, [], 'Write failure propagates so caller rolls back all changes');
