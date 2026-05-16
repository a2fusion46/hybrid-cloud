const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();
  
  // Set viewport to a good desktop resolution
  await page.setViewport({ width: 1440, height: 900 });

  // Navigate to the dashboard
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle2' });

  // Take the first screenshot (Baseline)
  await page.screenshot({ path: '../baseline_dashboard.png', fullPage: false });

  // Look for the "Trigger Stress Test" button and click it to simulate burst
  try {
    // Attempt to click the button by text or specific selector if known. 
    // Usually it's a button with text "Trigger Stress Test" or "Simulate Traffic Spike"
    const [button] = await page.$x("//button[contains(., 'Stress Test') or contains(., 'Simulate') or contains(., 'Burst')]");
    if (button) {
      await button.click();
      // Wait for UI to update (red alerts, etc.)
      await page.waitForTimeout(3000);
      await page.screenshot({ path: '../burst_dashboard.png', fullPage: false });
    }
  } catch (err) {
    console.log("Could not trigger stress test:", err);
  }

  await browser.close();
})();
