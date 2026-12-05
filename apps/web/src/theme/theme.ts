export interface Theme {
  colors: {
    canvas: string;
    text: string;
  };
}

/** Stub that defers to the browser's system colours until the real theme lands (#35). */
export const theme: Theme = {
  colors: {
    canvas: 'Canvas',
    text: 'CanvasText',
  },
};
