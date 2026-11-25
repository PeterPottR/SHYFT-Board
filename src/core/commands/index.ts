import { CommandRegistry } from "./registry";
import {
  createBoard,
  createConnector,
  createProject,
  deleteConnectors,
  elementCommands,
  updateConnector,
  updateProject,
  type ElementTypeLookup,
} from "./board";

export * from "./types";
export * from "./registry";
export * from "./history";
export * from "./bus";
export * from "./board";

/** Builds the app's command registry. New command modules register here. */
export function createCommandRegistry(lookup: ElementTypeLookup): CommandRegistry {
  const el = elementCommands(lookup);
  return new CommandRegistry().register(
    createProject,
    updateProject,
    createBoard,
    el.createElements,
    el.updateElements,
    el.updateContent,
    el.moveElements,
    el.deleteElements,
    createConnector,
    updateConnector,
    deleteConnectors,
  );
}
