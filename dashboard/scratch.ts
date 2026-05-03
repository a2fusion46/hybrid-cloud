export async function triggerStressTest(): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const res = await fetch("http://localhost:8080/stress_test", { method: "GET" });
    if (!res.ok) {
      throw new Error(`HTTP Error: ${res.status}`);
    }
    const data = await res.json();
    return { success: true, message: data.status || "Stress test triggered" };
  } catch (error: any) {
    console.error("triggerStressTest error:", error);
    return { success: false, error: error.message };
  }
}
