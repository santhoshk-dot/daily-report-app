import { app } from "./app";

const PORT = Number(process.env.PORT ?? 3000);

// Listen only on this computer, because plans and reports can contain private work.
app.listen(PORT, "127.0.0.1", () => {
  console.log(`Daily Report App is running at http://localhost:${PORT}`);
});
