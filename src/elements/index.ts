import { ChecklistElement } from "./checklist/model";
import { ChecklistView } from "./checklist/View";
import { ColumnElement } from "./column/model";
import { ColumnView } from "./column/View";
import { HeadingElement } from "./heading/model";
import { HeadingView } from "./heading/View";
import { TimelineElement } from "./timeline/model";
import { TimelineView } from "./timeline/View";
import { ImageElement } from "./image/model";
import { ImageView } from "./image/View";
import { LinkElement } from "./link/model";
import { LinkView } from "./link/View";
import { MarginElement } from "./margin/model";
import { MarginView } from "./margin/View";
import { ShotFrameElement } from "./shot-frame/model";
import { ShotFrameView } from "./shot-frame/View";
import { NoteElement } from "./note/model";
import { NoteView } from "./note/View";
import { elementRegistry } from "./registry";
import { SectionElement } from "./section/model";
import { SectionView } from "./section/View";
import { SunClockElement } from "./sun-clock/model";
import { SunClockView } from "./sun-clock/View";
import { ColourScriptElement } from "./colour-script/model";
import { ColourScriptView } from "./colour-script/View";
import { SwatchElement } from "./swatch/model";
import { SwatchView } from "./swatch/View";

/** Every element type registers here. Adding a type never touches src/canvas. */
let registered = false;
export function registerElements() {
  if (registered) return elementRegistry;
  registered = true;
  return elementRegistry
    .register(new NoteElement(), { Render: NoteView, card: true, shortcut: "n", toolbar: { order: 1, icon: "note" } })
    .register(new ChecklistElement(), {
      Render: ChecklistView,
      card: true,
      shortcut: "t",
      toolbar: { order: 1.5, icon: "checklist" },
    })
    .register(new TimelineElement(), {
      Render: TimelineView,
      card: true,
      shortcut: "m",
      toolbar: { order: 10, icon: "timeline" },
    })
    .register(new HeadingElement(), { Render: HeadingView, card: false, shortcut: "h", toolbar: { order: 2, icon: "heading" } })
    .register(new ImageElement(), { Render: ImageView, card: true, shortcut: "i", toolbar: { order: 3, icon: "image" } })
    .register(new LinkElement(), { Render: LinkView, card: true, shortcut: "l", toolbar: { order: 3.5, icon: "link" } })
    .register(new ShotFrameElement(), { Render: ShotFrameView, card: true, shortcut: "f", toolbar: { order: 11, icon: "frame" } })
    .register(new MarginElement(), { Render: MarginView, card: true, toolbar: { order: 19, icon: "margin" } })
    .register(new ColumnElement(), { Render: ColumnView, card: false, shortcut: "c", toolbar: { order: 4, icon: "column" } })
    .register(new SectionElement(), { Render: SectionView, card: false, shortcut: "s", toolbar: { order: 5, icon: "section" } })
    .register(new SunClockElement(), { Render: SunClockView, card: true, toolbar: { order: 12, icon: "sun" } })
    .register(new ColourScriptElement(), { Render: ColourScriptView, card: true, toolbar: { order: 13, icon: "colourScript" } })
    .register(new SwatchElement(), { Render: SwatchView, card: true, shortcut: "k", toolbar: { order: 3.5, icon: "swatch" } });
}
