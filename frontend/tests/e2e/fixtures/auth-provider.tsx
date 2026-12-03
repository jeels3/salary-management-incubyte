import { useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "../../../src/app/App";

export function ApplicationShell() {
  const [refreshCount, setRefreshCount] = useState(0);

  return (
    <>
      <button onClick={() => setRefreshCount((count) => count + 1)}>Refresh shell</button>
      <output aria-label="Shell refresh count">{refreshCount}</output>
      <App />
    </>
  );
}

window.history.replaceState(null, "", "/employees");
const root = document.getElementById("root");
if (!root) { throw new Error("Browser fixture root is missing"); }
createRoot(root).render(<ApplicationShell />);
