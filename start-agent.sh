#!/bin/bash
cd "$(dirname "$0")/cloud-burst"
nohup python3 cloud_burst.py > agent.log 2>&1 &
echo "Cloud burst agent started in background. PID: $!"

