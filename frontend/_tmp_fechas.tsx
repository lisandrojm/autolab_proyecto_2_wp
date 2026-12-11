import "./src/index.css";
import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ContractBulkContratadosTab } from "./src/components/contratos/ContractBulkTabs";
createRoot(document.getElementById("root")!).render(<MemoryRouter><div className="p-6"><ContractBulkContratadosTab allEstados={[]} contratoFrames={[]} /></div></MemoryRouter>);
