/* ============================================================
   npm run build — ยังเป็น react-scripts build (CRA) แต่ปรับให้เร็วขึ้น 4 จุด
   1) ปิด compiler หลัง build เสร็จ -> cache ของ webpack ถูกบันทึก
      (CRA 5 ไม่ปิดให้ จึงเริ่มใหม่ทั้งหมดทุกครั้ง)
   2) ย่อไฟล์ JS ด้วย SWC แทน Terser
      (อย่าเปลี่ยนเป็น esbuild : ไม่ตัดไอคอน react-icons ที่ไม่ใช้ ไฟล์โตจาก 4 MB เป็น 26 MB)
   3) ไม่แปลง library ใน node_modules ด้วย Babel ซ้ำ
      (browserslist เป็นเบราว์เซอร์รุ่นใหม่แล้ว ถ้าจะรองรับรุ่นเก่ากว่านี้ต้องเอากฎนี้กลับมา)
   4) ลบ cache ที่ไม่ได้ใช้เกิน 7 วัน ไม่ให้โตเป็นหลาย GB
   ถ้ามีปัญหา ใช้ของเดิมได้: npm run build:cra
============================================================ */
const start = Date.now();
const wpPath = require.resolve("webpack", { paths: [require.resolve("react-scripts/package.json")] });
const webpack = require(wpPath);

const DAY = 24 * 60 * 60 * 1000;

function speedUp(config) {
  const fromCra = (name) => require(require.resolve(name, { paths: [require.resolve("react-scripts/package.json")] }));
  const TerserPlugin = fromCra("terser-webpack-plugin");

  // เปลี่ยนเฉพาะตัวย่อ JS — ตัวย่อ CSS ของ CRA (ตัวที่ 2) ใช้ของเดิม
  config.optimization.minimizer[0] = new TerserPlugin({
    minify: TerserPlugin.swcMinify,
    extractComments: false,
    terserOptions: {
      compress: { ecma: 2020, comparisons: false },
      mangle: { safari10: true },
      format: { ecma: 2020, comments: false, asciiOnly: true },
    },
  });

  // กฎ babel ของ CRA สำหรับไฟล์นอก src (preset "babel-preset-react-app/dependencies")
  const oneOf = config.module.rules.find((r) => r && r.oneOf).oneOf;
  const deps = oneOf.findIndex((r) => JSON.stringify((r.options && r.options.presets) || "").includes("dependencies"));
  if (deps < 0) throw new Error("ไม่พบกฎ babel ของ node_modules ใน react-scripts — ใช้ npm run build:cra แทน");
  oneOf.splice(deps, 1);

  config.cache.maxAge = 7 * DAY;
  config.cache.buildDependencies.build = [__filename]; // แก้ไฟล์นี้ -> cache เริ่มใหม่
}

function patched(...args) {
  if (args[0] && args[0].optimization) speedUp(args[0]);
  const compiler = webpack(...args);
  if (compiler && typeof compiler.run === "function" && typeof compiler.close === "function") {
    const run = compiler.run.bind(compiler);
    compiler.run = (cb) => run((err, stats) => {
      compiler.close((closeErr) => {
        if (closeErr) console.warn("บันทึก cache ไม่สำเร็จ (ไม่กระทบไฟล์ build):", closeErr.message);
        cb(err, stats);
      });
    });
  }
  return compiler;
}
Object.assign(patched, webpack);
require.cache[wpPath].exports = patched;

process.on("exit", (code) => {
  if (code === 0) console.log(`\nใช้เวลา build ${((Date.now() - start) / 1000).toFixed(1)} วินาที`);
});

require("react-scripts/scripts/build");
