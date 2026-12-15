/** Only items present in every stay belong in the common section. */
export function compareGroups(lists: string[][], key: (item: string) => string) {
  const maps = lists.map(items => {
    const labels = new Map<string, string>();
    for (const item of items) {
      const id = key(item);
      if (id && !labels.has(id)) labels.set(id, item.trim());
    }
    return labels;
  });
  const shared = new Set([...maps[0]?.keys() ?? []].filter(id => maps.every(map => map.has(id))));
  return {
    common: [...shared].map(id => maps[0].get(id)!),
    differences: maps.map(map => [...map].filter(([id]) => !shared.has(id)).map(([, label]) => label)),
  };
}
