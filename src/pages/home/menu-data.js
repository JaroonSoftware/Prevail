import nav from '../../nav';
export const MODULES = [
 {code:'SO',title:'ขาย',english:'Sales',paths:['/quotation','/sales-order','/customers','/catalog','/so-by-product-report','/best-selling-product-report','/sales-history-customer-report',
   /* เดิมเมนู สินค้า (IC) — รวมเข้ากับ ขาย */
   '/items','/itemtype','/unit','/print-weight','/dry-report','/noodle-report','/fresh-report','/special-dry-report','/curry-paste-report','/fruit-report']},
 {code:'PU',title:'จัดซื้อ',english:'Purchasing',paths:['/purchase-order','/supplier']},
 {code:'AC',title:'บัญชี',english:'Accounting',paths:['/billing','/legacy-import','/receipt','/delivery-note','/pending-billing-report','/outstanding-by-customer-report','/so-by-customer-report','/profit-by-product-customer-report','/customers']},
 {code:'SH',title:'จัดส่ง',english:'Shipping',paths:['/shipping','/delivery-trip','/county']},
 {code:'AD',title:'ผู้ดูแลระบบ',english:'Administration',paths:['/users','/permissions']},
];
export function visibleMenus(role, username) {
 return nav.filter(item=>{
  if(item.type || !item.to || item.to==='/menu' || item.hidden) return false;
  if(item.usernames?.includes(username)) return true;
  return (!item.role || item.role.includes(role)) && !item.usernames && !item.hiddenRoles?.map(r=>r.toLowerCase()).includes(role);
 });
}
export const moduleForPath = path => MODULES.find(m=>m.paths.some(p=>path===p || path.startsWith(p+'/')));
export function readRecent(userId) {
 try {const rows=JSON.parse(localStorage.getItem('prevail-menu-recent:'+userId)||'[]');return Array.isArray(rows)?rows.filter(p=>typeof p==='string'&&p!=='/dashboard').slice(0,5):[];}catch{return [];}
}
/* Dashboard เปิดจากปุ่มมุมขวาบน ไม่เก็บ/ไม่แสดงในเมนู "เข้าใช้ล่าสุด" */
export function recordRecent(userId,path) {if(path==='/dashboard')return readRecent(userId);const next=[path,...readRecent(userId).filter(p=>p!==path)].slice(0,5);try{localStorage.setItem('prevail-menu-recent:'+userId,JSON.stringify(next));}catch{}return next;}

// Sections within a module; use only menus already visible to this user.
const MASTER_PATHS = new Set(['/customers', '/catalog', '/supplier', '/items', '/itemtype', '/unit', '/county', '/users']);
export function moduleMenuSections(module, menus) {
 const sections = { system: [], master: [], report: [] };
 if (!module) return sections;
 menus.filter(menu => module.paths.includes(menu.to)).forEach(menu => {
   const section = menu.to.includes('report') ? 'report' : MASTER_PATHS.has(menu.to) ? 'master' : 'system';
   sections[section].push(menu);
 });
 return sections;
}
