import { newId } from "../ids";
import type { BoardRecord, ProjectRecord, ProjectType } from "./records";

export interface NewProjectInput {
  title: string;
  client?: string;
  type?: ProjectType;
  now: string;
}

/** Builds a project and its root board (payload for the `project/create` command). */
export function newProjectRecords(input: NewProjectInput): { project: ProjectRecord; rootBoard: BoardRecord } {
  const projectId = newId("project");
  const rootBoard: BoardRecord = {
    id: newId("board"),
    projectId,
    parentBoardId: null,
    title: input.title,
    createdAt: input.now,
    updatedAt: input.now,
  };
  const project: ProjectRecord = {
    id: projectId,
    title: input.title,
    client: input.client ?? "",
    type: input.type ?? "spec",
    status: "draft",
    deadline: null,
    coverElementId: null,
    rootBoardId: rootBoard.id,
    activeGearProfileId: null,
    createdAt: input.now,
    updatedAt: input.now,
  };
  return { project, rootBoard };
}
