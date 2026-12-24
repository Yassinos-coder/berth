const START_MARKERS = ['==> Build started', '==> Deploy started'];

/** Reads the stage markers the agent writes into the build log. */
export class BuildMarker {
  static isStart(line: string): boolean {
    return START_MARKERS.includes(line);
  }
}
