#!/bin/bash
echo "==================================================="
echo "    Starting Hybrid Cloud Project (Linux/Mac)..."
echo "==================================================="

# Stop any existing agent or dashboard processes
echo "Stopping any existing project services..."
pkill -f "python3 cloud_burst.py" || true
pkill -f "next dev" || true
sleep 1

# Start the Python Autonomous Agent in the background
echo "Starting Cloud Burst Agent..."
cd cloud-burst || exit
python3 cloud_burst.py &
AGENT_PID=$!
cd ..

# Start the Next.js Dashboard in the background
echo "Starting Next.js Dashboard..."
cd dashboard || exit
npm run dev &
DASHBOARD_PID=$!
cd ..

echo "Both services have been launched in the background!"
echo "- Dashboard running on http://localhost:3000"
echo "- Agent running monitoring resources"
echo "To stop them, run: kill $AGENT_PID $DASHBOARD_PID"

echo ""
echo "Waiting for Next.js to start before launching the browser..."
sleep 4

# Launch the default browser
if command -v xdg-open &> /dev/null; then
    xdg-open "http://localhost:3000"
elif command -v open &> /dev/null; then
    open "http://localhost:3000"
else
    python3 -m webbrowser "http://localhost:3000"
fi
