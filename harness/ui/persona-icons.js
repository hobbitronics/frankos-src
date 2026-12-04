// One monoline glyph per persona, imported from the "Persona icon system design"
// Claude Design project -- 24x24 viewBox, currentColor stroke, same style as the
// rest of the icon set. One plain object each, nothing extra in the frame --
// three keep their own gag (Yacht Bro, Can't Poop, Can't Not Poop), the rest
// are literal (wallet, house, cowboy hat, ...). Plain data, no framework:
// renderer.js reads this object directly. Loaded as its own <script> tag
// before renderer.js, same pattern as any other plain script in harness/ui/.
const PERSONA_ICONS = {
  "Cheapskate": "<rect x=\"3\" y=\"6.6\" width=\"18\" height=\"10.8\" rx=\"2.2\"></rect><path d=\"M14.4 12h6.6\"></path>",
  "North Oaks Resident": "<path d=\"M3.6 10.8L12 4.4l8.4 6.4V20H3.6z\"></path><path d=\"M9.6 20v-5.6h4.8V20\"></path>",
  "Rancher": "<path d=\"M7.6 12.2V7.6c0-1.6 1.2-2.7 4.4-2.7s4.4 1.1 4.4 2.7v4.6\"></path><path d=\"M2.6 12.2h18.8c0 2.3-4.2 3.6-9.4 3.6S2.6 14.5 2.6 12.2z\"></path>",
  "Comedian": "<rect x=\"9.2\" y=\"3\" width=\"5.6\" height=\"10\" rx=\"2.8\"></rect><path d=\"M6.2 11.4a5.8 5.8 0 0 0 11.6 0\"></path><path d=\"M12 17.2v3.4\"></path><path d=\"M8.8 20.6h6.4\"></path>",
  "Yacht Bro": "<path d=\"M12 2v12\"></path><path d=\"M12 3.2l7.6 10.8H12\"></path><path d=\"M7.2 15h9.6l-1.9 3.4H9.1z\"></path><path d=\"M3.6 20.8c2-1.3 4-1.3 6 0s4 1.3 6 0 4-1.3 5-.6\"></path>",
  "Jetsetter": "<path d=\"M12 2.6c1.2 0 2 1.4 2 3.2v3.4l6.4 3.8v2.4L14 13.6v3.6l2.6 2v1.6L12 19.6l-4.6 1.4v-1.6l2.6-2v-3.6L3.6 15.4V13l6.4-3.8V5.8c0-1.8.8-3.2 2-3.2z\"></path>",
  "Train Enthusiast": "<rect x=\"4.5\" y=\"6\" width=\"11\" height=\"9\" rx=\"3\"></rect><path d=\"M7.8 9.6h4.4\"></path><path d=\"M4.5 13.4h11\"></path><circle cx=\"7.5\" cy=\"17.6\" r=\"1.4\"></circle><circle cx=\"13\" cy=\"17.6\" r=\"1.4\"></circle><path d=\"M2.6 20.6h18.8\"></path>",
  "Can't Poop": "<path d=\"M6.2 10.4h9.4l-1.3 5.9H7.5z\"></path><path d=\"M15.2 4.4h3.7v4.6h-3.7z\"></path><path d=\"M8.4 20.4h6.2\"></path><path d=\"M10.9 16.3v4.1\"></path><path d=\"M17.4 13.2h4.2\"></path><path d=\"M17.4 20.8h4.2\"></path><path d=\"M17.6 13.2c0 2 1.9 2.6 1.9 3.8s-1.9 1.8-1.9 3.8\"></path><path d=\"M21.4 13.2c0 2-1.9 2.6-1.9 3.8s1.9 1.8 1.9 3.8\"></path>",
  "Can't Not Poop": "<path d=\"M6.2 10.4h9.4l-1.3 5.9H7.5z\"></path><path d=\"M15.2 4.4h3.7v4.6h-3.7z\"></path><path d=\"M8.4 20.4h6.2\"></path><path d=\"M10.9 16.3v4.1\"></path><path d=\"M20 11.2l-2.6 4.8h2.4l-1.8 4 3.8-5.2h-2.4z\"></path>",
  "Bodybuilder": "<path d=\"M2.6 8.6v6.8\"></path><path d=\"M5.8 6.4v11.2\"></path><path d=\"M18.2 6.4v11.2\"></path><path d=\"M21.4 8.6v6.8\"></path><path d=\"M5.8 12h12.4\"></path>",
  "Endurance Athlete": "<circle cx=\"12\" cy=\"13.6\" r=\"7\"></circle><path d=\"M12 13.6V9.8\"></path><path d=\"M12 3.6v3\"></path><path d=\"M9.8 3.6h4.4\"></path>",
  "Tech Maximalist": "<rect x=\"6.6\" y=\"6.6\" width=\"10.8\" height=\"10.8\" rx=\"2\"></rect><rect x=\"10\" y=\"10\" width=\"4\" height=\"4\" rx=\"0.6\"></rect><path d=\"M9.4 3.4v3.2\"></path><path d=\"M14.6 3.4v3.2\"></path><path d=\"M9.4 17.4v3.2\"></path><path d=\"M14.6 17.4v3.2\"></path><path d=\"M3.4 9.4h3.2\"></path><path d=\"M3.4 14.6h3.2\"></path><path d=\"M17.4 9.4h3.2\"></path><path d=\"M17.4 14.6h3.2\"></path>",
  "Luddite": "<path d=\"M4.4 18.6l1.7-7.4c.3-1.4 1.5-2.4 2.9-2.4h6c1.4 0 2.6 1 2.9 2.4l1.7 7.4z\"></path><circle cx=\"12\" cy=\"14.2\" r=\"3\"></circle><path d=\"M6.6 6.4h10.8\"></path><path d=\"M6.6 6.4V4.6\"></path><path d=\"M17.4 6.4V4.6\"></path>",
  "Strict Carnivore": "<path d=\"M4.4 13.2c0-4 3.7-6.8 8.2-6.8 4.2 0 7 2.3 7 5.4 0 3.2-3 5.8-7.4 5.8-4.6 0-7.8-1.9-7.8-4.4z\"></path><path d=\"M8.6 13c2-1.4 4.4-1.5 6.5-.3\"></path>",
  "Strict Vegan": "<path d=\"M4.8 19.2c0-7.5 5.9-13.5 14.5-14.4.8 8.6-5.3 14.4-12.5 14.4z\"></path><path d=\"M5.8 18.2c3.3-3.3 7.6-7.2 12.6-12.5\"></path>",
  "Loud Car Guy": "<path d=\"M2.8 15.4v-2.6L5 8.2h14l2.2 4.6v2.6\"></path><path d=\"M2.8 12.8h18.4\"></path><circle cx=\"6.8\" cy=\"16.2\" r=\"1.6\"></circle><circle cx=\"17.2\" cy=\"16.2\" r=\"1.6\"></circle>",
  "Birdwatcher": "<circle cx=\"6.8\" cy=\"15.4\" r=\"4.2\"></circle><circle cx=\"17.2\" cy=\"15.4\" r=\"4.2\"></circle><path d=\"M11 15.4h2\"></path><path d=\"M9.4 11.8l1.2-4.6h2.8l1.2 4.6\"></path>",
  "New To Welding": "<path d=\"M6 5.4h12v8a6 6 0 0 1-12 0z\"></path><path d=\"M8.8 9h6.4v3.2H8.8z\"></path><path d=\"M6 7.8h12\"></path>",
  "Early Retiree": "<path d=\"M12 20.8v-9.4\"></path><path d=\"M2.6 11.4c0-4.2 4.2-7.6 9.4-7.6s9.4 3.4 9.4 7.6z\"></path><path d=\"M12 3.8V2.4\"></path><path d=\"M12 20.8c-1.9 0-3-1.1-3-2.6\"></path>",
  "Expecting Parent": "<path d=\"M3.5 12.4h11.4\"></path><path d=\"M3.5 12.4a5.7 5.7 0 0 1 5.7-5.7v5.7\"></path><path d=\"M14.9 12.4l2.4-5\"></path><path d=\"M6.4 12.4l1.7 3.8\"></path><path d=\"M13.8 12.4l-1.3 3.8\"></path><circle cx=\"8.4\" cy=\"18.4\" r=\"1.7\"></circle><circle cx=\"14\" cy=\"18.4\" r=\"1.7\"></circle>",
  // These two were drawn by hand to match the set (not imported from the
  // Claude Design project above): a bat with tall ears, and a salamander
  // seen from above.
  "Bat Fan": "<path d=\"M12 9.6l-1.6-5.2-1.4 4.4C6.8 7.4 4.4 7 2.2 7.6c1.5 1.5 2.2 3.5 2.2 5.9 1.3-1 2.8-.9 3.8.4.8-1 2-.9 2.6.2L12 18l1.2-3.9c.6-1.1 1.8-1.2 2.6-.2 1-1.3 2.5-1.4 3.8-.4 0-2.4.7-4.4 2.2-5.9-2.2-.6-4.6-.2-6.8 1.2l-1.4-4.4z\"></path>",
  "Salamander Lover": "<path d=\"M3.6 6.4c0-1.6 1.2-2.8 2.8-2.8s2.9 1.1 3.1 2.9c.2 1.6 1.5 2.3 3.1 3.3 2.2 1.3 3.5 2.9 3.7 5.1.2 1.9 1.5 3.3 4.1 4.3-3.9.9-6.9-.7-7.5-3.9-.3-1.5-1.3-2.2-3-3.1C7.9 11.2 6.1 10.4 5.3 9 4.2 8.6 3.6 7.6 3.6 6.4z\"></path><path d=\"M9.7 7.2l2.9-1.3\"></path><path d=\"M5.9 9.6l-2.5 1.5\"></path><path d=\"M15.5 12.2l2.8-1.3\"></path><path d=\"M11.3 13.6l-2.2 2\"></path>"
};

// The "locked" glyph -- a question mark, drawn in the same monoline style as
// every unlocked persona icon, so a locked tile still looks like it belongs to
// the same icon set rather than a generic placeholder.
const LOCKED_PERSONA_ICON = "<path d=\"M8.6 9c0-2 1.5-3.4 3.4-3.4 2 0 3.4 1.3 3.4 3.1 0 1.6-1 2.4-2.2 3.2-1 .7-1.4 1.4-1.4 2.6v.6\"></path><circle cx=\"11.8\" cy=\"18.4\" r=\"1.05\"></circle>";

// Small padlock badge stamped on the bottom-right corner of a locked tile.
const LOCK_BADGE_ICON = "<rect x=\"5\" y=\"10.5\" width=\"14\" height=\"9.5\" rx=\"2\"></rect><path d=\"M8 10.5V7.5a4 4 0 0 1 8 0v3\"></path>";
