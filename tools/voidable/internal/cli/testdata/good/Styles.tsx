export const Styles = ({ hue, name }: { hue: number; name: string }) => (
  <>
    {/* <style>{`:root { --void-nope: 1 }`}</style> */}
    <style>{`
      :root { --void-accent-hue: ${hue}; --void-${name}: 1; }
      @property --void-mine { syntax: "<number>"; inherits: true; initial-value: 0; }
    `}</style>
  </>
);
