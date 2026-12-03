# Lakeview Board

A touchscreen dashboard served by a 15-inch Skylight on the household Wi-Fi. The left third shows Wellington Brown/Purple trains, the #8 at Halsted & George and the #76 at Diversey & Mildred. Lakeview weather and a combined iCloud agenda share the right side. Tap the expand button for full-screen transit.

## Using the home dashboard

Fully Kiosk Browser opens `http://127.0.0.1:8787/` on the Skylight. On another device connected to the same trusted LAN, use the Skylight’s private IPv4 address on port 8787. The USB setup tool’s `status` command shows its current address. The dashboard and calendar endpoint require the paired Wi-Fi router. The host checks the private IPv4 subnet and both default gateways, including the IPv6 link-local router identity. If the router is replaced, deliberately re-pair over USB. The server listens on loopback and the paired private IPv4 interface. It serves read-only HTTP to devices on that subnet. Internet access supplies CTA, weather, iCloud and repository updates. Use the LAN address directly, without forwarding a router port or exposing it through a tunnel.

## Automatic iCloud updates

In Calendar on your Mac, turn on **Public Calendar** for each iCloud calendar you want to include and copy its subscription link. Each original Apple link grants read access anywhere to the person holding it. The display fetches the links directly from Apple. [Apple sharing guide](https://support.apple.com/guide/calendar/share-calendars-icl32362/mac)

With the display connected over authorized USB, double-click **scripts/Connect iCloud Calendars.command** on the Mac. Paste a link at each hidden prompt. Press Return on an empty line to finish. Rerun the tool to add calendars later. It tests each subscription before saving it and recognizes an already saved link. The order in which calendars were added gives their one-based numbers. To remove one, run the tool with `remove NUMBER` over USB. The change takes effect immediately on the host. Turn off Public Calendar in Apple Calendar to revoke the original link.

The host stores the source links and recent event summaries in Android app-private storage. It refreshes each feed every 15 minutes, expands the next 21 days of events, and retains the last successful result for a temporarily unavailable feed. Browser clients check once a minute. Titles, calendar names, dates and times are available to anyone on the trusted LAN. The setup interface is a local Android socket restricted to the authorized ADB shell. GitHub receives the application code and build assets. The app uses no dashboard passphrase.

## Updates and installation

A push to main runs the calendar tests, builds React and the on-device calendar parser, and publishes **board.zip** as a GitHub Release. The host checks for the latest release every 15 minutes. It verifies GitHub’s SHA-256 digest, the release commit, the host API version and the referenced assets, then tests the new calendar parser with a synthetic event on the device before atomically saving the bundle. Open dashboards check the installed version once a minute and refresh when it changes. Network or verification failures keep the installed bundle available. Native Android host changes require a signed APK update over USB.

For frontend development, install Node 22.12+, run `npm ci`, then `npm run dev`. Run `node --test scripts/calendar.test.mjs` and `scripts/bundle.sh VERSION` to create the web release locally. To build the Android host, supply JDK 17, API 33 android.jar, Android build-tools 35, a DER private signing key and its certificate using the variables in `scripts/build-host.sh`. Keep signing materials outside the repository.

Install the APK with `adb -d install --no-incremental -r PATH_TO_APK`, open **Lakeview Board Host**, and run the setup tool with `pair` on home Wi-Fi. In Fully, set **Web Content Settings → Start URL** to the loopback URL above. The host starts after a normal reboot. To remove it and its stored calendar data, uninstall `household.skylight.board`. The stock Skylight app and the separate overnight display schedule are independent.
