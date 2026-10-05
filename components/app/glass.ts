// Cards that sit over the page ribbon: translucent with a blur, so the light shows through.
// Each card fades itself in: fading an ancestor instead would hold the blur back until the
// animation ends and make it jump.
export const GLASS = "bg-card/60 backdrop-blur-xl animate-fade-in";
