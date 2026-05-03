#!/bin/bash
echo "Stopping cloud burst agent..."
pkill -f "python3 cloud_burst.py"
echo "Agent stopped."
