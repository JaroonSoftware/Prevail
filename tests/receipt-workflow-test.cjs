// Exercise the real HTTP handler and multipart uploads through PHP CGI, with a PDO test double.
// Run with node tests/receipt-workflow-test.cjs (set PHP_CGI if needed).
const fs = require("fs");
const path = require("path");
const os = require("os");
const assert = require("assert/strict");
const { spawnSync } = require("child_process");
const cgi = process.env.PHP_CGI || (process.platform === "win32" ? "C:/xampp/php/php-cgi.exe" : "php-cgi");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prevail-re-"));
const script = path.join(dir, "endpoint.php");
const files = path.join(dir, "receipt", "RE999");
const api = path.resolve(__dirname, "../api/receipt");
const handler = fs.readFileSync(path.join(api, "manage.php"), "utf8");
const fixture = String.raw`<?php
define('UPLOAD_ROOT', __DIR__);
require_once ${JSON.stringify(path.join(api, "cash.php").replaceAll("\\", "/"))};
$token = (object)['userid'=>42];
function assert_permission($db,$token,$menu,$action) {
    if ($menu !== 'receipt' || $action !== 'delete') throw new Exception('permission');
}
function document_number($db,$kind,$allocate) { return 'RE999'; }
class DbConnect { function connect(){return new Fixture();} }
class Fixture extends PDO {
    public function __construct(){}
    public function beginTransaction():bool{return true;}
    public function inTransaction():bool{return true;}
    public function commit():bool{header('X-Test-Commit: yes');return true;}
    public function rollBack():bool{header('X-Test-Rollback: yes');return true;}
    public function prepare(string $sql,array $options=[]):PDOStatement|false{return new Statement($sql);}
}
class Statement extends PDOStatement {
    private array $rows=[];
    public function __construct(private string $sql){}
    public function execute(?array $params=null):bool {
        $s=$this->sql;
        $case=getenv('TEST_CASE');
        if (substr_count($s,'?')!==count($params)) throw new Exception('placeholder count');
        if (str_contains($s,'FROM bl_master WHERE')) $this->rows=[['cuscode'=>'C','active_status'=>'Y','doc_status'=>'รอออกใบเสร็จรับเงิน','total_price'=>100,'discount'=>5]];
        elseif (str_starts_with($s,'SELECT r.recode')) $this->rows=$case==='duplicate' ? [['RE1']] : [];
        elseif (str_starts_with($s,'SELECT 1 FROM receipt_detail')) $this->rows=[]; // not a cash bill
        elseif (str_starts_with($s,'SELECT DISTINCT blcode')) $this->rows=['B1','B2'];
        elseif (str_contains($s,'FROM receipt WHERE')) $this->rows=[['active_status'=>$case==='cancelled'?'N':'Y','doc_status'=>'รอชำระเงิน','total_paid'=>$case==='paid'?10:0]];
        elseif (str_contains($s,'FROM receipt_payment')) $this->rows=$case==='payment'?[['code'=>1]]:[];
        elseif (str_contains($s,'INSERT INTO attachments_control')) {
            if ($params[0]!=='RE999' || !is_file($params[4])) throw new Exception('wrong attachment');
            if ($case==='fail' && $params[2]===2) throw new Exception('simulated failure');
            header('X-Test-File: '.$params[2]);
        } elseif (str_starts_with($s,'UPDATE receipt SET')) header('X-Test-Cancel: '.$params[0]);
        elseif (str_starts_with($s,'UPDATE bl_master SET')) header('X-Test-Bill: '.$params[1]);
        elseif (str_starts_with($s,'UPDATE somaster s')) header('X-Test-Sale: '.$params[1]);
        elseif (!str_starts_with($s,'INSERT INTO receipt')) throw new Exception($s);
        return true;
    }
    public function fetch(int $mode=PDO::FETCH_DEFAULT,int $orientation=PDO::FETCH_ORI_NEXT,int $offset=0):mixed{return $this->rows[0]??false;}
    public function fetchColumn(int $column=0):mixed{return $this->rows[0][$column]??false;}
    public function fetchAll(int $mode=PDO::FETCH_DEFAULT,mixed ...$args):array{return $this->rows;}
}
`;
function request(scenario, method, count = 0, expected = count) {
  const payload = { header: { cuscode: "C", redate: "2026-12-06", recode: "RE-preview" },
    detail: [{ blcode: "B1", total_price: 100, discount: 5 }] };
  const parts = ['name="payload"\r\n\r\n' + JSON.stringify(payload), 'name="file_count"\r\n\r\n' + expected];
  for (let i=0;i<count;i++) parts.push('name="files[]"; filename="same.pdf"\r\nContent-Type: application/pdf\r\n\r\n' + (scenario === "empty" ? "" : "%PDF-1.4 sample"));
  const input = method === "POST" ? parts.map(p => "--retest\r\nContent-Disposition: form-data; "+p+"\r\n").join("")+"--retest--\r\n" : "";
  const r = spawnSync(cgi, [], {input, encoding:"utf8", cwd:dir, env:{...process.env,
    REDIRECT_STATUS:"200", SCRIPT_FILENAME:script, REQUEST_METHOD:method, QUERY_STRING:"code=RE999",
    CONTENT_TYPE:"multipart/form-data; boundary=retest", CONTENT_LENGTH:String(Buffer.byteLength(input)), TEST_CASE:scenario}});
  if (r.error) throw r.error;
  assert.equal(r.status,0,r.stderr+r.stdout);
  return r.stdout;
}
try {
  fs.writeFileSync(script,fixture+handler.slice(handler.indexOf("$conn = (new DbConnect)")));
  for (const [scenario,n,expected,reason] of [["missing",0,0,"กรุณาแนบ"],["partial",1,2,"ไม่ครบ"],["empty",1,1,"อัปโหลด"],["duplicate",1,1,"ไม่พร้อม"],["fail",2,2,"simulated failure"]]) {
    const result=request(scenario,"POST",n,expected);
    assert.match(result,/X-Test-Rollback: yes/);
    assert.ok(JSON.parse(result.slice(result.indexOf("{"))).message.includes(reason),result);
    assert.deepEqual(fs.existsSync(files)?fs.readdirSync(files):[],[]);
    console.log("PASS",scenario);
  }
  const saved=request("ok","POST",2);
  assert.match(saved,/X-Test-Commit: yes/);
  assert.match(saved,/X-Test-File: 2/);
  assert.equal(fs.readdirSync(files).length,2);
  console.log("PASS two same-name uploads linked to final number");
  for (const scenario of ["paid","payment","cancelled"]) {
    const result=request(scenario,"DELETE");
    assert.match(result,/X-Test-Rollback: yes/);
    assert.doesNotMatch(result,/X-Test-Cancel/);
    console.log("PASS blocked",scenario);
  }
  const cancelled=request("ok","DELETE");
  for (const header of ["Commit: yes","Cancel: 42","Bill: B2","Sale: B2"]) assert.ok(cancelled.includes("X-Test-"+header),cancelled);
  assert.equal(fs.readdirSync(files).length,2);
  console.log("PASS unpaid cancellation, linked bills, sales and retained files");
} finally {
  if (fs.existsSync(files)) {
    for (const name of fs.readdirSync(files)) fs.unlinkSync(path.join(files,name));
    fs.rmdirSync(files);
    fs.rmdirSync(path.dirname(files));
  }
  if (fs.existsSync(script)) fs.unlinkSync(script);
  fs.rmdirSync(dir);
}
