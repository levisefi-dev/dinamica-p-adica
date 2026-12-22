import {PGL2} from "../core/algebra.js";

/** A projective change of coordinates, composed before applying the embedding. */
export class ProjectiveChart {
  constructor(matrix) { this.matrix=matrix; }
  static zoom(field,center,m) { return new ProjectiveChart(PGL2.zoom(field,center,m)); }
  static inversion(field) { return new ProjectiveChart(PGL2.inversion(field)); }
  point(point) { return this.matrix.apply(point); }
  map(map) { return map.conjugate(this.matrix); }
  embed(model,point) { return model.embedPoint(this.point(point)); }
  invert() { return new ProjectiveChart(PGL2.inversion(this.matrix.field).compose(this.matrix)); }
  static request({chartMode,center,zoomPower,matrix}) {
    return {mode:chartMode,center,m:zoomPower,matrix};
  }
}
