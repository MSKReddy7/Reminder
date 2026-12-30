import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { useReducedMotion } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { T, useColors } from "./ui";

// One full-screen triangle. The shader folds successive strands of a ring around the progress dial.
const vertex = `attribute vec2 position;
varying vec2 point;
void main(){point=position;gl_Position=vec4(position,0.,1.);}`;
const fragment = `precision highp float;
varying vec2 point;
uniform float phase;
uniform float light;
void main(){
 float r=length(point);
 float a=atan(point.y,point.x);
 float base=.745+.047*cos(a*3.+phase)+.033*sin(a*2.-phase);
 float bend=.108*sin(2.*a+phase)+.038*cos(5.*a-.9);
 float bright=0.;
 float w=.0026;
 for(int i=0;i<20;i++){
   float f=float(i)/19.;
   float x=f*2.-1.;
   float band=base+x*bend+.038*sin(3.*a+4.4*f-phase)+.026*x;
   float d=abs(r-band);
   float s=(1.-smoothstep(.0003,w+.001,d))*(.32+.68*f);
   bright+=s*.72+.023*exp(-d*62.);
 }
 float glow=exp(-abs(r-base)*9.)*.15;
 float alpha=clamp(bright+glow,0.,1.)*smoothstep(.45,.61,r)*(1.-smoothstep(.945,1.,r));
 vec3 color=mix(vec3(.40,.98,.75),vec3(.01,.42,.30),light);
 gl_FragColor=vec4(color*alpha,alpha);
}`;
function renderer(gl: ExpoWebGLRenderingContext) {
  const program = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error("Shader unsupported");
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const pos = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
  const phase = gl.getUniformLocation(program, "phase"),
    light = gl.getUniformLocation(program, "light");
  return (amount: number, isLight: boolean) => {
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(phase, amount);
    gl.uniform1f(light, isLight ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.endFrameEXP();
  };
}
export function Orbit({ percent, size }: { percent: number; size: number }) {
  const c = useColors(),
    reduced = useReducedMotion();
  const draw = useRef<ReturnType<typeof renderer> | null>(null);
  const [ready, setReady] = useState(false);
  const init = useCallback(
    (gl: ExpoWebGLRenderingContext) => {
      try {
        draw.current = renderer(gl);
        draw.current(1, c.light);
        setReady(true);
      } catch {
        setReady(false);
      }
    },
    [c.light],
  );
  useEffect(() => {
    if (!ready || !draw.current) return;
    let frame = 0;
    const start = Date.now();
    const step = () => {
      const t = reduced ? 1 : Math.min(1, (Date.now() - start) / 1050);
      draw.current?.(1 + percent * 0.016 - 0.95 * (1 - t) ** 3, c.light);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [percent, ready, c.light, reduced]);
  return (
    <View
      accessible
      accessibilityLabel={percent + " percent complete"}
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <GLView
        pointerEvents="none"
        style={{ width: size, height: size, position: "absolute" }}
        onContextCreate={init}
      />
      <Svg
        width={size}
        height={size}
        viewBox="0 0 160 160"
        style={{ position: "absolute" }}
      >
        {!ready && (
          <Circle
            cx={80}
            cy={80}
            r={60}
            stroke={c.green}
            strokeWidth={1.5}
            fill="none"
          />
        )}
        <Circle
          cx={80}
          cy={80}
          r={42}
          stroke={c.line}
          strokeWidth={2}
          fill="none"
        />
        {percent > 0 && (
          <Circle
            cx={80}
            cy={80}
            r={42}
            stroke={c.green}
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={[(264 * percent) / 100, 264]}
            rotation={-90}
            origin="80,80"
          />
        )}
      </Svg>
      <T
        bold
        size={percent === 100 ? size * 0.147 : size * 0.176}
        style={{ letterSpacing: -1 }}
      >
        {percent}%
      </T>
    </View>
  );
}
