/** Other names a player appears under in tournaments (name change, typos): a small line under the name. */
export function OtherNames({ names }: { names: string[] }) {
  if (!names.length) return null;
  return (
    <div className="other-names" title={`V turnajích také jako: ${names.join(', ')}`}>
      v turnajích: {names.join(', ')}
    </div>
  );
}
