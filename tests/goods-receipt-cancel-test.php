<?php
require_once __DIR__ . '/../api/goodsreceipt/receiving.php';

// Exercise the transaction logic without connecting to the application database.
class ReceiptFixture extends PDO {
    public $gr = ['active_status'=>'Y','doc_status'=>'รอชั่งสินค้า'];
    public $labels = [['used_label'=>0]];
    public $issued = [];
    public $lines = [
        ['pocode'=>'A','stcode'=>'X','qty'=>1.5],
        ['pocode'=>'A','stcode'=>'X','qty'=>2.5],
        ['pocode'=>'B','stcode'=>'Y','qty'=>2],
    ];
    public $items = [
        'A'=>[['code'=>1,'stcode'=>'X','qty'=>10,'recamount'=>10]],
        'B'=>[['code'=>2,'stcode'=>'Y','qty'=>2,'recamount'=>2]],
    ];
    public $statuses = ['A'=>'รับของครบแล้ว','B'=>'รับของครบแล้ว'];
    public $fail = false;
    public function __construct() {}
    public function inTransaction(): bool { return true; }
    public function prepare(string $query, array $options=[]): PDOStatement|false {
        return new ReceiptStatement($this,$query);
    }
    public function run(string $sql,array $p): array {
        if (str_contains($sql,'FROM grmaster')) return $p[0]==='GR1' ? [$this->gr] : [];
        if (str_contains($sql,'FROM grbarcode b')) return $this->labels;
        if (str_contains($sql,'FROM items_barcode')) return $this->issued;
        if (str_contains($sql,'FROM grdetail')) return $this->lines;
        if (str_contains($sql,'FROM pomaster')) return [['active_status'=>'Y','doc_status'=>$this->statuses[$p[0]]]];
        if (str_contains($sql,'FROM podetail')) {
            return array_filter($this->items[$p[0]],fn($r)=>!isset($p[1]) || $r['stcode']===$p[1]);
        }
        if (str_starts_with($sql,'UPDATE podetail')) {
            foreach ($this->items[$p[2]] as &$r) if ($r['code']===$p[1]) $r['recamount']=$p[0];
        } elseif (str_starts_with($sql,'UPDATE pomaster')) {
            $this->statuses[$p[2]]=$p[0];
        } elseif (str_starts_with($sql,'DELETE FROM grbarcode') && $p===['GR1']) {
            $this->labels=[];
        } elseif (str_starts_with($sql,'UPDATE grmaster') && $p[1]==='GR1') {
            if ($this->fail) throw new RuntimeException('write failed');
            $this->gr['active_status']='N';
            $this->gr['updated_by']=$p[0];
        } else throw new LogicException($sql);
        return [];
    }
}
class ReceiptStatement extends PDOStatement {
    private array $rows;
    public function __construct(private ReceiptFixture $db, private string $sql) {}
    public function execute(?array $params=null): bool {
        $this->rows=$this->db->run($this->sql,$params);
        return true;
    }
    public function fetch(int $mode=PDO::FETCH_DEFAULT,int $orientation=PDO::FETCH_ORI_NEXT,int $offset=0): mixed {
        return $this->rows[0] ?? false;
    }
    public function fetchAll(int $mode=PDO::FETCH_DEFAULT,mixed ...$args): array { return $this->rows; }
}
function check($ok,$message) {
    if (!$ok) throw new LogicException($message);
    echo "PASS $message\n";
}
function reject($db,$message) {
    try { gr_cancel($db,'GR1','staff'); }
    catch (RuntimeException $e) { check(str_contains($e->getMessage(),$message),$message); return; }
    throw new LogicException("Expected rejection: $message");
}
$db=new ReceiptFixture();
gr_cancel($db,'GR1','staff');
check($db->items['A'][0]['recamount']==6 && $db->items['B'][0]['recamount']==0,'Reverse only this GR, including repeated products');
check($db->statuses===['A'=>'ยังรับของไม่ครบ','B'=>'ยังไม่ได้รับของ'],'Refresh all linked orders');
check(!$db->labels && count($db->lines)===3 && $db->gr['active_status']==='N' && $db->gr['updated_by']==='staff','Keep history and clear pending labels');
reject($db,'ถูกยกเลิกแล้ว');
check($db->items['A'][0]['recamount']==6,'No double reversal');
$db=new ReceiptFixture();
$db->items['A'][0]['recamount']=14;
gr_cancel($db,'GR1','staff');
check($db->statuses['A']==='รับของครบแล้ว','Other receipts can still cover the order');
$db=new ReceiptFixture();
$db->labels[]=['used_label'=>1];
reject($db,'บาร์โค้ด');
$db=new ReceiptFixture();
$db->issued[]=['barcode_id'=>123];
reject($db,'มีบาร์โค้ดสินค้าแล้ว');
$db=new ReceiptFixture();
$db->gr['doc_status']='ชั่งสินค้ายังไม่ครบ';
reject($db,'เริ่มชั่ง');
$db=new ReceiptFixture();
$db->statuses['B']='ยกเลิก';
reject($db,'ไม่พบใบสั่งซื้อ');
$db=new ReceiptFixture();
$db->items['A']=[];
reject($db,'ไม่พบสินค้า');
$db=new ReceiptFixture();
$db->items['A'][0]['recamount']=3;
reject($db,'ยอดรับสะสมไม่พอ');
$db=new ReceiptFixture();
$db->fail=true;
reject($db,'write failed');
