import test from "node:test";
import assert from "node:assert/strict";
import { between, FILMS, nameLines, operatorTheme, PAGE_FILMS, POSES, sceneMarkup } from "./partnerScene.js";
import { logoColours } from "./logoColours.js";

const paint = (...parts) => new Uint8ClampedArray(parts.flatMap(([colour, n]) => Array.from({ length: n }, () => colour).flat()));

test("a building takes the main colours of the logo", () => {
  assert.deepEqual(logoColours(paint([[136, 49, 37, 255], 900], [[179, 124, 39, 255], 90], [[26, 26, 24, 255], 30], [[255, 255, 255, 0], 2000])), { main: "#883125", accent: "#b37c27", dark: "#1a1a18", board: "#ffffff" });
  const blue = logoColours(paint([[20, 80, 200, 255], 500], [[255, 255, 255, 255], 800]));
  assert.equal(blue.main, "#1450c8"); assert.equal(blue.accent, "#b37c27"); assert.equal(blue.board, "#ffffff");
});

test("a white logo gets a dark signboard, and hard colours stay readable", () => {
  assert.notEqual(logoColours(paint([[255, 255, 255, 255], 500])).board, "#ffffff");
  assert.notEqual(logoColours(paint([[77, 11, 28, 255], 500])).main, "#4d0b1c", "not lost against the wine sky");
  assert.match(logoColours(paint([[0, 0, 0, 255], 500])).main, /^#[0-9a-f]{6}$/);
  assert.match(logoColours(new Uint8ClampedArray(0)).main, /^#[0-9a-f]{6}$/);
  assert.ok(parseInt(logoColours(paint([[250, 230, 40, 255], 500])).main.slice(1, 3), 16) < 220, "bright yellow is toned down");
});

test("names and links in the picture are made safe", () => {
  assert.doesNotMatch(sceneMarkup({ name: "<script>x</script>" }), /<script/);
  assert.doesNotMatch(sceneMarkup({ logo: 'x" onload="y' }), /" onload="/);
});

test("films end on the pose the page rests on, and steps move smoothly", () => {
  for (const [film, pose] of [["soon", "soon"], ["open", "open"], ["invite", "together"]]) {
    const end = FILMS[film].at(FILMS[film].length + 4), rest = { ...POSES[pose] };
    for (const key of ["apart", "court", "windows", "lit", "counters", "walk", "crowd", "sign"]) assert.equal(end[key], rest[key], `${film} ${key}`);
    assert.ok(Math.abs(end.shake - 1) < .01);
  }
  assert.equal(between(POSES.terms, POSES.company, 0).bridge, 0); assert.equal(between(POSES.terms, POSES.company, 1).bridge, 1);
});

test("an operator's building is the same size as ours, with our logo and their name", () => {
  const svg = sceneMarkup(operatorTheme("Spicy <treatz> pvt ltd")), walls = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="204" height="(\d+)" fill="(#[0-9a-f]{6})" ?\/>/g)].filter(wall => Number(wall[3]) > 100);
  assert.equal(walls.length, 2); assert.deepEqual(walls[0].slice(2, 4), walls[1].slice(2, 4)); assert.match(svg, /logo-red\.png/); assert.doesNotMatch(svg, /<treatz>/);
  assert.deepEqual(nameLines("Spicy treatz pvt ltd"), ["Spicy treatz", "pvt ltd"]); assert.deepEqual(nameLines("Annapurna"), ["Annapurna"]);
  assert.deepEqual({ ...PAGE_FILMS.arrive.at(9) }, POSES.terms); assert.ok(!FILMS.arrive, "Never drawn for an email");
});
