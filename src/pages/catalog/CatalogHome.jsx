import React, { useState } from "react";
import { Tabs } from "antd";
import CatalogAccess from "./MyAccess";
import CustomerOverview from "./CustomerOverview";

/* จำแท็บไว้ เพื่อให้กลับมาที่เดิมหลังเปิดแก้ไขแคตตาล็อก */
const TAB_KEY = "prevail.catalog.tab";

export default function CatalogHome() {
  const [tab, setTab] = useState(() => (sessionStorage.getItem(TAB_KEY) === "overview" ? "overview" : "list"));
  return <Tabs activeKey={tab} onChange={(key) => { sessionStorage.setItem(TAB_KEY, key); setTab(key); }} items={[
    { key: "list", label: "รายการแคตตาล็อก", children: <CatalogAccess /> },
    { key: "overview", label: "ภาพรวมแต่ละลูกค้า", children: <CustomerOverview /> },
  ]} />;
}
