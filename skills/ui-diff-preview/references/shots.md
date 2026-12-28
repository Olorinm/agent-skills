# Captures

Start with [the example](../examples/shots.json). Each section contains a title and items with unique id, title, optional detail, and selector. Use CSS, an array for a union crop, an object like `{"selector":"li","nth":1}`, or `:viewport`. Override with beforeSelector / afterSelector. A null override plus beforeNote / afterNote represents an intentional absence.

Capture starts in an isolated context per side, item and theme. Each action object contains one of click, clickOptional, clickText, clickRoleButton, hover, waitFor, press, openHash, navigate, scrollSelector (with top or "bottom"), or wait (milliseconds). Prefer waitFor to a fixed delay. Use actions then beforeActions / afterActions. Cleanup runs side-specific steps then cleanup. Optional scene passes a key to the navigation hook. Use pad, dx, dy, width, height for crop tuning. The CLI --width and --height set the CSS viewport.

Use annotations at the top level or --annotate file.json with an array of {selector, label, detail, text?, scene?, side?, offset?, color?}. Use --variants with {label,options:[{label,css}]} or an array of groups for after-only styles. --after-script adds a browser script to the local after document. --shot writes a verification PNG.

The overview embeds both themes. Coverage records captured, absent and failed slots in a sidecar named after the output with .coverage.json appended. Failed required shots return a nonzero exit code. For serve, pass --out to request the sidecar.
