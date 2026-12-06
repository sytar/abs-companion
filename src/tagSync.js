export const VALID_TAG_SYNC_MODES = ['off', 'simple', 'per_user', 'average'];

function formatStarValue(rating) {
  const rounded = Math.round(Number(rating) * 2) / 2;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function sanitizeUsername(username) {
  return String(username || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'user';
}

export function computeNextTags({ existingTags = [], mode, username, userRating, avgRating }) {
  const tags = Array.isArray(existingTags) ? [...existingTags] : [];
  if (!mode || mode === 'off') {
    return { changed: false, tags };
  }

  let pattern;
  let newTag = null;

  if (mode === 'simple') {
    pattern = /^\d+(?:\.5)?-stars?$/i;
    if (userRating !== null && userRating !== undefined) {
      const val = formatStarValue(userRating);
      newTag = `${val}-${val === '1' ? 'star' : 'stars'}`;
    }
  } else if (mode === 'per_user') {
    const slug = sanitizeUsername(username);
    pattern = new RegExp(`^${slug}:\\d+(?:\\.5)?-stars?$`, 'i');
    if (userRating !== null && userRating !== undefined) {
      const val = formatStarValue(userRating);
      newTag = `${slug}:${val}-${val === '1' ? 'star' : 'stars'}`;
    }
  } else if (mode === 'average') {
    pattern = /^avg-\d+(?:\.5)?-stars?$/i;
    if (avgRating !== null && avgRating !== undefined) {
      const val = formatStarValue(avgRating);
      newTag = `avg-${val}-${val === '1' ? 'star' : 'stars'}`;
    }
  } else {
    return { changed: false, tags };
  }

  const filtered = tags.filter((t) => !pattern.test(String(t)));
  if (newTag && !filtered.includes(newTag)) {
    filtered.push(newTag);
  }

  const changed =
    filtered.length !== tags.length ||
    filtered.some((t, i) => t !== tags[i]);

  return { changed, tags: filtered, appliedTag: newTag };
}

export async function syncItemRatingTag({ absClient, db, session, itemId }) {
  const userRow = db.getUser(session.userId);
  const mode = userRow?.tag_sync_mode || 'off';
  if (mode === 'off') {
    return { synced: false, mode, reason: 'disabled' };
  }

  const canUpdate = Boolean(
    session.permissions?.update ||
    session.permissions?.admin ||
    session.userType === 'root' ||
    session.userType === 'admin'
  );
  if (!canUpdate) {
    return { synced: false, mode, reason: 'no_permission' };
  }

  const item = await absClient.getItem(session.absToken, itemId);
  const userRatingRow = db.getUserRating(session.userId, itemId);
  const agg = db.getItemRatingAggregate(itemId);

  const { changed, tags, appliedTag } = computeNextTags({
    existingTags: item.tags,
    mode,
    username: session.username,
    userRating: userRatingRow?.rating ?? null,
    avgRating: agg.avgRating
  });

  if (changed) {
    await absClient.updateItemTags(session.absToken, itemId, tags);
  }

  return { synced: true, changed, mode, appliedTag, tags };
}
