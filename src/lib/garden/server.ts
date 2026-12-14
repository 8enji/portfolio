import "../server-only.js";
import { getGardenPool } from "./pool.js";
import { GardenRepository } from "./repository.js";

export function getGarden(): GardenRepository {
    return new GardenRepository(getGardenPool());
}
