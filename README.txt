Control your WiFi Maytronics Dolphin pool robot from Homey. The app uses the same cloud as the MyDolphin Plus app and stays connected live: what the robot does shows up in Homey within seconds. You log in just like in the MyDolphin Plus app, with your email address and a code sent by email. After that you stay logged in.

ON THE DEVICE
- Cleaning on/off: starts in your preferred mode with your own duration, or stops the robot.
- Status: off, starting, cleaning, delayed start, weekly schedule or error.
- Mode and time left of the current cycle.
- Next cycle: when the robot will clean next, from the weekly schedule or the delayed start.
- Filter: from empty to full, on robots with a filter indicator.
- Errors with a clear description, such as "Robot stuck", and what you can do about it.
- Power supply offline, WiFi signal and number of cycles.
- LED and water temperature on robots that have them (for example the M700).

HOMEY SCHEDULE
Let Homey start the robot at set times. In the device settings you choose the days (every day, Mon–Sat, Mon–Fri or weekend), the time, the mode and the duration, plus up to two exceptions, for example Regular every night and Ultra clean on Sunday. For a different time per day, use the week overview under Configure app. Next cycle shows when the robot starts again. From a Flow you can pause the schedule, skip the next cycle or run it once in another mode, and a trigger tells you when a planned cycle did not start.

FLOWS
When: cleaning started or finished (with minutes), error occurred or cleared, filter (almost) full, power supply offline or back online, water temperature reported, planned cycle did not start, login expired.
And: is cleaning, power supply online, has an error, schedule enabled for a day, mode supported.
Then: start in a mode with a duration, set, pause, skip or change the Homey schedule, stop, go to the pickup point, change the duration of the current cycle, set or disable the weekly schedule per day, delayed start, reset the filter indicator, LED on/off, mode and brightness, drive manually, measure water temperature, refresh status.

For example, start an extra cycle after a storm, stop the robot when someone goes swimming, or get a message when the filter is full or the WiFi drops.

LOG
Each cleaning cycle can be put on the Homey timeline, with start and end time, duration, mode and any errors. Insights shows the minutes per cycle, the WiFi signal and when the power supply was offline.

PER MODEL
The app reads from the robot which modes and features it has. The lists only show the modes of your robot, and features your robot does not have are refused with a clear message. Tested with the Dolphin M5. Other WiFi Dolphins in MyDolphin Plus use the same protocol. Bluetooth-only robots are not supported.

This is an unofficial app. It is not made, supported or endorsed by Maytronics. Dolphin and Maytronics are trademarks of Maytronics Ltd. Source code and full manual: github.com/martijndekoning/Dolphin-Zwembadrobot-Homey
