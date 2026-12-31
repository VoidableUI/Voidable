export const Rows = ({ role }: { role: string }) => (
  <void-rows>
    <void-row tabIndex={0} onClick={open}><void-row-text>Kiruna 3</void-row-text></void-row>
    <void-row role={role}><void-row-text>Svalbard</void-row-text></void-row>
    <void-row><void-row-text><button type="button" onClick={open}>Troll</button></void-row-text></void-row>
  </void-rows>
);
