import { Engine, API, rand } from "../engine";
import { WanderAround } from "./scripts/behaviour";
import { BorderCollision } from "./scripts/collisions";
import { MIN_TRIANGLES } from "./config";
import { setupUI, apiDropdownList } from "./ui";

const gcText = "Spawned Geometry: ";
const fpsText = "FPS: ";
const renderMode = document.getElementById("renderMode");
const geometryCounter = document.getElementById("geometry");
const fpsCounter = document.getElementById("framerate");
const avgFramerate = document.getElementById("avgFramerate");

const geometrySlider = document.getElementById("geometryCount") as HTMLInputElement;
const triangleDisplay = document.getElementById("triangleCountDisplay");

const engine = new Engine({ canvas: document.querySelector("canvas") });

let FPS = 0;
let avgFPS = 0;
let framesPassed = 0;

function resetStats() {
  FPS = 0;
  avgFPS = 0;
  framesPassed = 0;
}

function initGeometry(triangles: number) {
  for (let i = 0; i < triangles; ++i) {
    let obj = engine.spawn(rand(-0.75, 0.75), rand(-0.75, 0.75), 0.3, new Float32Array([rand(0, 1), rand(0, 1), rand(0, 1), 1]));
    obj.setBehaviourFunction(new WanderAround(obj, 0.001));
    obj.setBehaviourFunction(new BorderCollision(obj));
  }
}

async function runBenchmark(api: API | "auto", triangles: number) {
  if (!(await engine.setBackend(api))) return;

  resetStats();
  if (engine.backend) apiDropdownList.value = engine.backend;
  initGeometry(triangles);
}

engine.on("frame", (deltaTime) => {
  const renderer = engine.renderer;
  if (!renderer) return;

  framesPassed++;
  FPS = 1000 / deltaTime;
  avgFPS += FPS;

  if (geometryCounter && fpsCounter && renderMode && avgFramerate) {
    renderMode.innerHTML = "Renderer: " + renderer.currentAPI;
    geometryCounter.innerHTML = gcText + renderer.geometryCount;
    fpsCounter.innerHTML = fpsText + FPS.toFixed(0);
    avgFramerate.innerHTML = "Avg FPS: " + (avgFPS / framesPassed).toFixed(0);
  }
});

setupUI((api, triangles) => {
  console.log("Switching to:", api.toUpperCase(), "with", triangles, "triangles");
  runBenchmark(api, triangles);
});

async function main() {
  const triangleCount = MIN_TRIANGLES;

  if (geometrySlider && triangleDisplay) {
    // Set initial value
    geometrySlider.value = triangleCount.toString();
    triangleDisplay.textContent = geometrySlider.value;

    // Update display when slider changes
    geometrySlider.addEventListener("input", () => {
      triangleDisplay.textContent = geometrySlider.value;
    });
  }

  engine.start();
  await runBenchmark("auto", triangleCount);
}

await main();
