/**
 * Official API Publishers for Myumminess Distribution Network
 * Zero external npm dependencies (native Node 22 fetch) so it runs seamlessly in Vercel Serverless & MCP.
 */

export async function publishToFacebook(payload, env = process.env) {
  const version = env.META_GRAPH_VERSION || 'v21.0';
  const pageId = env.META_PAGE_ID;
  const token = env.META_PAGE_ACCESS_TOKEN;

  if (!pageId || !token) {
    throw new Error('Missing META_PAGE_ID or META_PAGE_ACCESS_TOKEN for Facebook Page publishing.');
  }

  const { body, first_comment, image_url } = payload;
  if (!body) throw new Error('Facebook payload requires `body`.');

  // 1. Publish main post WITHOUT external Shopee link in body (avoids Meta reach throttling)
  let postRes;
  if (image_url) {
    postRes = await fetch(`https://graph.facebook.com/${version}/${pageId}/photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: image_url,
        caption: body,
        published: true,
        access_token: token,
      }),
    });
  } else {
    postRes = await fetch(`https://graph.facebook.com/${version}/${pageId}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: body,
        access_token: token,
      }),
    });
  }

  const postJson = await postRes.json();
  if (!postRes.ok || postJson.error) {
    throw new Error(`Facebook publish error: ${postJson.error?.message || postRes.status}`);
  }

  const postId = postJson.post_id || postJson.id;
  let commentId = null;

  // 2. Immediately attach affiliate link as the 1st comment (VN KOL best practice)
  if (first_comment) {
    const cmtRes = await fetch(`https://graph.facebook.com/${version}/${postId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: first_comment,
        access_token: token,
      }),
    });
    const cmtJson = await cmtRes.json();
    if (!cmtRes.ok || cmtJson.error) {
      throw new Error(`Facebook post created (${postId}) but 1st comment failed: ${cmtJson.error?.message || cmtRes.status}`);
    }
    commentId = cmtJson.id;
  }

  return {
    channel: 'facebook',
    external_post_id: postId,
    first_comment_id: commentId,
    external_url: `https://www.facebook.com/${postId}`,
  };
}

export async function publishToThreads(payload, env = process.env) {
  const userId = env.THREADS_USER_ID;
  const token = env.THREADS_ACCESS_TOKEN;

  if (!userId || !token) {
    throw new Error('Missing THREADS_USER_ID or THREADS_ACCESS_TOKEN for Threads publishing.');
  }

  const posts = Array.isArray(payload.posts) && payload.posts.length
    ? payload.posts
    : [payload.text].filter(Boolean);

  if (!posts.length) throw new Error('Threads payload requires `posts` array or `text`.');

  let rootPostId = null;
  let previousPostId = null;
  const publishedIds = [];

  for (let i = 0; i < posts.length; i += 1) {
    const text = posts[i];
    const params = new URLSearchParams({
      media_type: 'TEXT',
      text,
      access_token: token,
    });
    if (previousPostId) {
      params.set('reply_to_id', previousPostId);
    }

    const createRes = await fetch(`https://graph.threads.net/v1.0/${userId}/threads`, {
      method: 'POST',
      body: params,
    });
    const createJson = await createRes.json();
    if (!createRes.ok || createJson.error) {
      throw new Error(`Threads container creation failed (part ${i + 1}): ${createJson.error?.message || createRes.status}`);
    }

    const pubParams = new URLSearchParams({
      creation_id: createJson.id,
      access_token: token,
    });
    const pubRes = await fetch(`https://graph.threads.net/v1.0/${userId}/threads_publish`, {
      method: 'POST',
      body: pubParams,
    });
    const pubJson = await pubRes.json();
    if (!pubRes.ok || pubJson.error) {
      throw new Error(`Threads publish failed (part ${i + 1}): ${pubJson.error?.message || pubRes.status}`);
    }

    previousPostId = pubJson.id;
    if (!rootPostId) rootPostId = pubJson.id;
    publishedIds.push(pubJson.id);
  }

  return {
    channel: 'threads',
    external_post_id: rootPostId,
    thread_part_ids: publishedIds,
    external_url: `https://www.threads.net/t/${rootPostId}`,
  };
}

export async function publishToInstagram(payload, env = process.env) {
  const version = env.META_GRAPH_VERSION || 'v21.0';
  const igUserId = env.META_IG_USER_ID;
  const token = env.META_PAGE_ACCESS_TOKEN;

  if (!igUserId || !token) {
    throw new Error('Missing META_IG_USER_ID or META_PAGE_ACCESS_TOKEN for Instagram publishing.');
  }

  const { caption, media_url, media_type = 'IMAGE', story_sticker_text, dm_keyword, dm_reply } = payload;
  if (!media_url) {
    // Instagram Content Publishing API requires an image or video URL for feed/Reel posts.
    // Return a clean manual-assist result with the ready-to-paste Story Sticker & DM automation pack.
    return {
      channel: 'instagram',
      mode: 'story_and_dm_pack_only',
      external_post_id: null,
      note: 'Instagram Graph API requires a public media_url (image/video) to publish a Feed/Reel post. Copy-ready caption, Story link sticker, and Comment-to-DM pack are attached.',
      story_sticker_text,
      dm_keyword,
      dm_reply,
    };
  }

  const createBody =
    media_type === 'REELS'
      ? { media_type: 'REELS', video_url: media_url, caption, access_token: token }
      : { image_url: media_url, caption, access_token: token };

  const createRes = await fetch(`https://graph.facebook.com/${version}/${igUserId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(createBody),
  });
  const createJson = await createRes.json();
  if (!createRes.ok || createJson.error) {
    throw new Error(`Instagram container creation failed: ${createJson.error?.message || createRes.status}`);
  }

  const pubRes = await fetch(`https://graph.facebook.com/${version}/${igUserId}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: createJson.id, access_token: token }),
  });
  const pubJson = await pubRes.json();
  if (!pubRes.ok || pubJson.error) {
    throw new Error(`Instagram publish failed: ${pubJson.error?.message || pubRes.status}`);
  }

  return {
    channel: 'instagram',
    external_post_id: pubJson.id,
    external_url: `https://www.instagram.com/p/${pubJson.id}/`,
    story_sticker_text,
    dm_keyword,
    dm_reply,
  };
}

async function githubGetFile(repo, branch, filePath, token) {
  const res = await fetch(`https://api.github.com/repos/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub GET ${filePath} failed (${res.status})`);
  const json = await res.json();
  const content = Buffer.from(json.content, 'base64').toString('utf8');
  return { sha: json.sha, content };
}

async function githubPutFile(repo, branch, filePath, contentStr, message, sha, token) {
  const body = {
    message,
    content: Buffer.from(contentStr, 'utf8').toString('base64'),
    branch,
  };
  if (sha) body.sha = sha;

  const res = await fetch(`https://api.github.com/repos/${repo}/contents/${filePath}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`GitHub PUT ${filePath} failed (${res.status}): ${json.message || 'unknown'}`);
  }
  return json.commit?.sha;
}

/**
 * Publishes/updates a product card in content/products-list.json and syncs content/affiliate-links.json
 * via GitHub Contents API (which triggers automatic Vercel deployment on myumminess.com).
 */
export async function publishToWebsite({ product, linkEntry, commitMessage, dryRun = false }, env = process.env) {
  const repo = env.GITHUB_REPO || 'myumminess/myumminess';
  const branch = env.GITHUB_BRANCH || 'main';
  const token = env.GITHUB_TOKEN;

  if (dryRun || !token) {
    return {
      channel: 'website',
      mode: dryRun ? 'dry_run' : 'no_github_token_preview',
      repo,
      branch,
      product_preview: product,
      link_preview: linkEntry,
      note: token
        ? 'Dry run — no commit written.'
        : 'GITHUB_TOKEN not set; returning preview payload. Set GITHUB_TOKEN to auto-commit to myumminess.com.',
    };
  }

  // 1. Update content/products-list.json
  const productsFile = await githubGetFile(repo, branch, 'content/products-list.json', token);
  const products = productsFile ? JSON.parse(productsFile.content) : [];

  let updatedProduct;
  const idx = products.findIndex(
    (p) => (product.id && p.id === product.id) || p.title?.toLowerCase() === product.title?.toLowerCase()
  );

  if (idx >= 0) {
    updatedProduct = { ...products[idx], ...product };
    products[idx] = updatedProduct;
  } else {
    const nextId = products.reduce((max, p) => Math.max(max, Number(p.id) || 0), 0) + 1;
    updatedProduct = {
      id: nextId,
      title: product.title,
      subtitle: product.subtitle || 'Recommended',
      description: product.description || '',
      image: product.image || '',
      tags: product.tags || [],
      category: product.category || 'daily',
      shopeeHref: product.shopeeHref,
      price: product.price || 'Xem trên Shopee',
      badge: product.badge || 'MY PICK',
      badgeColor: product.badgeColor || 'matcha',
      kind: product.kind || 'matcha',
      featured: product.featured ?? false,
      featuredHome: product.featuredHome ?? false,
      homeSection: product.homeSection || '',
      homeOrder: product.homeOrder || 0,
      order: products.length + 1,
      status: 'live',
    };
    products.push(updatedProduct);
  }

  const msg = commitMessage || `Shop: publish affiliate product "${updatedProduct.title}"`;
  const productsCommitSha = await githubPutFile(
    repo,
    branch,
    'content/products-list.json',
    `${JSON.stringify(products, null, 2)}\n`,
    msg,
    productsFile?.sha,
    token
  );

  // 2. Sync content/affiliate-links.json static fallback
  let linksCommitSha = null;
  if (linkEntry?.slug) {
    const linksFile = await githubGetFile(repo, branch, 'content/affiliate-links.json', token);
    const linksMap = linksFile ? JSON.parse(linksFile.content) : {};
    linksMap[linkEntry.slug] = {
      slug: linkEntry.slug,
      product_id: updatedProduct.id,
      product_name: updatedProduct.title,
      shopee_short_url: linkEntry.shopee_short_url,
      channel_urls: linkEntry.channel_urls || {},
      active: true,
    };
    linksCommitSha = await githubPutFile(
      repo,
      branch,
      'content/affiliate-links.json',
      `${JSON.stringify(linksMap, null, 2)}\n`,
      `Links: sync /go/${linkEntry.slug}`,
      linksFile?.sha,
      token
    );
  }

  const siteBase = (env.SITE_BASE_URL || 'https://www.myumminess.com').replace(/\/+$/, '');
  return {
    channel: 'website',
    mode: 'github_committed',
    external_post_id: productsCommitSha,
    links_commit_sha: linksCommitSha,
    external_url: `${siteBase}/Shop.html`,
    product: updatedProduct,
  };
}
