import { BehaviourScript, Engine, GameObject, Input, rand } from "../../engine";
import { WanderAround } from "./behaviour";

export class SpawnObject extends BehaviourScript {
    private engine: Engine;
    private range: number;

    constructor(obj: GameObject, engine: Engine, range: number) {
        super(obj);
        this.engine = engine;
        this.range = range;
    }

    update() {
        if (Input.isKeyDown("Space")) {
            let obj = this.engine.spawn(
                rand(this.gameObject.position[0] - this.range, this.gameObject.position[0] + this.range),
                rand(this.gameObject.position[1] - this.range, this.gameObject.position[1] + this.range),
                rand(0.2, 0.5),
                new Float32Array([rand(0, 1), rand(0, 1), rand(0, 1), 1])
            );
            obj.setBehaviourFunction(new WanderAround(obj, 0.001));
        }
    }
}
