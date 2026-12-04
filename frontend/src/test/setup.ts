import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { resetMaterialsCatalogStore } from "../shared/catalog/materialsCatalogStore";

afterEach(() => {
  resetMaterialsCatalogStore();
});


