const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

// Line spacing is in CSS pixels, so a short header and a full screen look alike.
const FRAGMENT = `precision mediump float;
uniform float t;uniform float scale;uniform vec3 ink;
void main(){
  vec2 p=gl_FragCoord.xy/scale;
  float w=sin(p.y*.17+sin(p.x*.0045+t*.5)*4.+sin(p.x*.011-t*.35)*2.);
  float a=smoothstep(.9,1.,w)*.55;
  gl_FragColor=vec4(ink*a,a);
}`;

const FRAME_MS = 1000 / 30;
const MAX_PIXEL_RATIO = 1.5;

/**
 * Draws the water lines into a canvas: at most 30 frames a second, only while
 * visible, one still frame when the visitor prefers reduced motion, and nothing
 * at all where WebGL is unavailable.
 */
export class WaterRenderer {
  static start(canvas: HTMLCanvasElement): (() => void) | undefined {
    const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = WaterRenderer.link(gl);
    if (!program) return;

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const time = gl.getUniformLocation(program, 't');
    const scale = gl.getUniformLocation(program, 'scale');
    gl.uniform3fv(
      gl.getUniformLocation(program, 'ink'),
      WaterRenderer.rgb(getComputedStyle(canvas).getPropertyValue('--water')),
    );

    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = 0;
    let visible = true;

    const draw = (ms: number) => {
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.uniform1f(scale, ratio);
      gl.uniform1f(time, ms / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const tick = (ms: number) => {
      frame = requestAnimationFrame(tick);
      if (ms - last < FRAME_MS) return;
      last = ms;
      draw(ms);
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      if (still.matches) return draw(0);
      if (visible) frame = requestAnimationFrame(tick);
    };

    // requestAnimationFrame already pauses in hidden tabs; this covers scrolling away.
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      sync();
    });
    observer.observe(canvas);
    still.addEventListener('change', sync);
    sync();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      still.removeEventListener('change', sync);
    };
  }

  private static link(gl: WebGLRenderingContext): WebGLProgram | null {
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
  }

  private static rgb(hex: string): [number, number, number] {
    const value = Number.parseInt(hex.trim().slice(1), 16);
    return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
  }
}
