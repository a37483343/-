import { loadCanvasImageAssetPreview, type LoadedCanvasImageAsset } from './imageAssetLoader';
import type { CanvasImageDrawItem, CanvasImageRenderer, CanvasImageRendererMetrics } from './types';

interface WebGLImageRendererOptions {
  onInvalidate: () => void;
}

type TextureCacheEntry =
  | { status: 'loading'; request: Promise<LoadedCanvasImageAsset | undefined> }
  | { status: 'loaded'; asset: LoadedCanvasImageAsset; texture: WebGLTexture }
  | { status: 'failed' };

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Unable to create WebGL shader.');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || 'Unable to compile WebGL shader.';
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, `
    attribute vec2 a_position;
    attribute vec2 a_texCoord;
    uniform vec2 u_resolution;
    varying vec2 v_texCoord;

    void main() {
      vec2 zeroToOne = a_position / u_resolution;
      vec2 clipSpace = zeroToOne * 2.0 - 1.0;
      gl_Position = vec4(clipSpace.x, -clipSpace.y, 0.0, 1.0);
      v_texCoord = a_texCoord;
    }
  `);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform sampler2D u_image;
    uniform float u_opacity;
    varying vec2 v_texCoord;

    void main() {
      vec4 color = texture2D(u_image, v_texCoord);
      gl_FragColor = vec4(color.rgb, color.a * u_opacity);
    }
  `);
  const program = gl.createProgram();
  if (!program) {
    throw new Error('Unable to create WebGL program.');
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || 'Unable to link WebGL program.';
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

function coverQuad(item: CanvasImageDrawItem, asset: LoadedCanvasImageAsset) {
  const sourceWidth = asset.width || 1;
  const sourceHeight = asset.height || 1;
  const itemRatio = item.width / item.height;
  const sourceRatio = sourceWidth / sourceHeight;
  let u0 = 0;
  let v0 = 0;
  let u1 = 1;
  let v1 = 1;

  if (sourceRatio > itemRatio) {
    const visibleWidth = itemRatio / sourceRatio;
    u0 = (1 - visibleWidth) / 2;
    u1 = u0 + visibleWidth;
  } else if (sourceRatio < itemRatio) {
    const visibleHeight = sourceRatio / itemRatio;
    v0 = (1 - visibleHeight) / 2;
    v1 = v0 + visibleHeight;
  }

  const x0 = item.x;
  const y0 = item.y;
  const x1 = item.x + item.width;
  const y1 = item.y + item.height;

  return new Float32Array([
    x0, y0, u0, v0,
    x1, y0, u1, v0,
    x0, y1, u0, v1,
    x0, y1, u0, v1,
    x1, y0, u1, v0,
    x1, y1, u1, v1,
  ]);
}

function rectQuad(item: CanvasImageDrawItem) {
  const x0 = item.x;
  const y0 = item.y;
  const x1 = item.x + item.width;
  const y1 = item.y + item.height;

  return new Float32Array([
    x0, y0, 0, 0,
    x1, y0, 1, 0,
    x0, y1, 0, 1,
    x0, y1, 0, 1,
    x1, y0, 1, 0,
    x1, y1, 1, 1,
  ]);
}

export class WebGLImageRenderer implements CanvasImageRenderer {
  private canvas?: HTMLCanvasElement;
  private gl?: WebGLRenderingContext;
  private program?: WebGLProgram;
  private buffer?: WebGLBuffer;
  private placeholderTexture?: WebGLTexture;
  private positionLocation = -1;
  private texCoordLocation = -1;
  private resolutionLocation: WebGLUniformLocation | null = null;
  private opacityLocation: WebGLUniformLocation | null = null;
  private metrics: CanvasImageRendererMetrics = { width: 0, height: 0, pixelRatio: 1 };
  private items: CanvasImageDrawItem[] = [];
  private textureCache = new Map<string, TextureCacheEntry>();
  private disposed = false;
  private onInvalidate: () => void;

  constructor(options: WebGLImageRendererOptions) {
    this.onInvalidate = options.onInvalidate;
  }

  mount(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      stencil: false,
    });
    if (!gl) {
      throw new Error('WebGL renderer is unavailable.');
    }

    const program = createProgram(gl);
    const buffer = gl.createBuffer();
    if (!buffer) {
      gl.deleteProgram(program);
      throw new Error('Unable to create WebGL buffer.');
    }

    this.gl = gl;
    this.program = program;
    this.buffer = buffer;
    this.positionLocation = gl.getAttribLocation(program, 'a_position');
    this.texCoordLocation = gl.getAttribLocation(program, 'a_texCoord');
    this.resolutionLocation = gl.getUniformLocation(program, 'u_resolution');
    this.opacityLocation = gl.getUniformLocation(program, 'u_opacity');
    this.placeholderTexture = this.createPlaceholderTexture();
    this.disposed = false;

    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  setMetrics(metrics: CanvasImageRendererMetrics) {
    this.metrics = metrics;
    if (!this.canvas || !this.gl) {
      return;
    }

    const width = Math.max(1, Math.round(metrics.width * metrics.pixelRatio));
    const height = Math.max(1, Math.round(metrics.height * metrics.pixelRatio));
    if (this.canvas.width !== width) {
      this.canvas.width = width;
    }
    if (this.canvas.height !== height) {
      this.canvas.height = height;
    }
  }

  setItems(items: CanvasImageDrawItem[]) {
    this.items = items;
  }

  invalidate() {
    this.draw();
  }

  dispose() {
    this.disposed = true;
    if (this.gl) {
      this.textureCache.forEach((entry) => {
        if (entry.status === 'loaded') {
          this.gl?.deleteTexture(entry.texture);
          entry.asset.release();
        }
      });
      if (this.buffer) {
        this.gl.deleteBuffer(this.buffer);
      }
      if (this.program) {
        this.gl.deleteProgram(this.program);
      }
      if (this.placeholderTexture) {
        this.gl.deleteTexture(this.placeholderTexture);
      }
    }
    this.textureCache.clear();
    this.items = [];
    this.gl = undefined;
    this.program = undefined;
    this.buffer = undefined;
    this.placeholderTexture = undefined;
  }

  private createPlaceholderTexture() {
    const gl = this.gl;
    if (!gl) {
      return undefined;
    }
    const texture = gl.createTexture();
    if (!texture) {
      return undefined;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([118, 124, 132, 70]),
    );
    return texture;
  }

  private createTexture(asset: LoadedCanvasImageAsset) {
    const gl = this.gl;
    if (!gl) {
      return undefined;
    }
    const texture = gl.createTexture();
    if (!texture) {
      return undefined;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, asset.image);
    return texture;
  }

  private ensureTexture(item: CanvasImageDrawItem) {
    const cached = this.textureCache.get(item.assetId);
    if (cached) {
      return cached;
    }

    const request = loadCanvasImageAssetPreview(item.assetId, item.alt)
      .then((asset) => {
        if (this.disposed || !asset) {
          asset?.release();
          return undefined;
        }
        const texture = this.createTexture(asset);
        if (texture) {
          this.textureCache.set(item.assetId, { status: 'loaded', asset, texture });
        } else {
          asset.release();
          this.textureCache.set(item.assetId, { status: 'failed' });
          this.onInvalidate();
          return undefined;
        }
        this.onInvalidate();
        return asset;
      })
      .catch(() => {
        if (!this.disposed) {
          this.textureCache.set(item.assetId, { status: 'failed' });
          this.onInvalidate();
        }
        return undefined;
      });

    const entry: TextureCacheEntry = { status: 'loading', request };
    this.textureCache.set(item.assetId, entry);
    return entry;
  }

  private draw() {
    const gl = this.gl;
    if (!gl || !this.program || !this.buffer || !this.canvas) {
      return;
    }

    const { width, height, pixelRatio } = this.metrics;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(this.positionLocation);
    gl.vertexAttribPointer(this.positionLocation, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(this.texCoordLocation);
    gl.vertexAttribPointer(this.texCoordLocation, 2, gl.FLOAT, false, 16, 8);
    gl.uniform2f(this.resolutionLocation, width * pixelRatio, height * pixelRatio);

    this.items.forEach((item) => {
      const cached = this.ensureTexture(item);
      if (cached.status !== 'loaded') {
        if (this.placeholderTexture) {
          const scaledItem = {
            ...item,
            x: item.x * pixelRatio,
            y: item.y * pixelRatio,
            width: item.width * pixelRatio,
            height: item.height * pixelRatio,
          };
          gl.bindTexture(gl.TEXTURE_2D, this.placeholderTexture);
          gl.uniform1f(this.opacityLocation, Math.min(item.opacity, 0.72));
          gl.bufferData(gl.ARRAY_BUFFER, rectQuad(scaledItem), gl.STREAM_DRAW);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
        return;
      }
      const scaledItem = {
        ...item,
        x: item.x * pixelRatio,
        y: item.y * pixelRatio,
        width: item.width * pixelRatio,
        height: item.height * pixelRatio,
      };
      gl.bindTexture(gl.TEXTURE_2D, cached.texture);
      gl.uniform1f(this.opacityLocation, item.opacity);
      gl.bufferData(gl.ARRAY_BUFFER, coverQuad(scaledItem, cached.asset), gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    });
  }
}
