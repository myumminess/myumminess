/**
 * Medium-Oriented Vietnamese KOL Content Generator for Myumminess (Nguyễn Hồ Trà My / Chị Ba)
 * Voice profile derived from @myumminess (TikTok/IG) & @myngonlanh (FB):
 * - Warm, witty Saigon 9x energy ("mấy keo", "các chị em", "mọi người", "My" / "mình")
 * - Certified Health Coach (INN) lens: green/clean/healthy living that feels effortless & fun — never preachy or hard-sell
 * - Future-ready for a dedicated TikTok Affiliate account (`tiktok_affiliate` / `tt_aff`)
 */

const ANGLE_HOOKS = {
  review: {
    fb: (name) => `Mấy keo hỏi My hoài về ${name}, nay dùng đủ lâu mới dám lên bài review thật lòng cho cả nhà nè 🌿✨`,
    ig: (name) => `Dùng ${name} xong mới hiểu sao mấy chị em hay hỏi xin link hoài luôn á 🌿`,
    threads: (name) => `Mấy keo nào đang ngắm ${name} mà còn lăn tăn thì đọc nhanh 3 điểm My thích nhất nha 👇`,
    tiktok_affiliate: (name) => `[Hook 3s] Mấy keo ơi, ${name} này có thực sự đáng tiền không? Test nhanh cùng My nha!`,
  },
  recipe: {
    fb: (name) => `Trời SG nắng kiểu này chỉ muốn làm món healthy mát lạnh nhanh gọn — bí quyết của My nằm ở ${name} đó 🥣✨`,
    ig: (name) => `5 phút xong bữa ngon lành không áp lực với ${name} — mấy keo lưu lại làm liền nha 🥑`,
    threads: (name) => `Sáng nay lại bày biện với ${name}, công nhận ăn healthy mà chọn đúng đồ thì nhàn hơn hẳn mấy keo ạ.`,
    tiktok_affiliate: (name) => `[Hook 3s] Bữa healthy 5 phút cho mấy keo bận rộn — điểm ăn tiền nằm ở ${name}!`,
  },
  deal: {
    fb: (name) => `Báo nhẹ mấy keo nè: ${name} món tủ nhà My đang có giá siêu êm trên Shopee, ai hay dùng thì tranh thủ gom luôn nha 🛒💚`,
    ig: (name) => `Deal đẹp cho món tủ ${name} hôm nay — mấy keo lưu lại kẻo hết mã nha ✨`,
    threads: (name) => `Mấy keo ổn ko? 😂 Báo gấp là ${name} nhà My hay dùng đang có deal ngon trên Shopee nha.`,
    tiktok_affiliate: (name) => `[Hook 3s] Canh mãi mới thấy ${name} xuống giá đẹp vậy — mấy keo bấm giỏ hàng góc trái nha!`,
  },
  routine: {
    fb: (name) => `Sống xanh - sạch - khỏe đâu cần cầu kỳ, một góc nhỏ routine mỗi ngày của My luôn có mặt ${name} 🌿`,
    ig: (name) => `Routine tối giản mà vui vẻ mỗi ngày của My cùng ${name} ✨`,
    threads: (name) => `Bận tới đâu My vẫn giữ đúng 1 thói quen nhỏ với ${name}, nhẹ người hơn hẳn á mấy keo.`,
    tiktok_affiliate: (name) => `[Hook 3s] 1 món nhỏ xíu trong routine mỗi ngày của My mà ai qua nhà cũng hỏi: ${name}!`,
  },
};

export function generateVietnameseCampaignVariants({
  campaignId,
  productName,
  brief,
  price = 'Xem giá trên Shopee',
  category = 'daily',
  angle = 'review',
  toneProfile = 'myumminess_chiba_sg',
  dmKeyword = 'LINK',
  includeDisclosure = true,
  brandedUrls = {},
  imageUrl = '',
}) {
  const hooks = ANGLE_HOOKS[angle] || ANGLE_HOOKS.review;
  const disclosure = includeDisclosure
    ? '\n\n#myumminess #myngonlanh #healthyvn #shopeeaffiliate #affiliate'
    : '\n\n#myumminess #myngonlanh #healthyvn';

  const webUrl = brandedUrls.web_shop || brandedUrls.website || '';
  const fbUrl = brandedUrls.fb_cmt || brandedUrls.facebook || '';
  const igStoryUrl = brandedUrls.ig_story || brandedUrls.instagram || '';
  const igBioUrl = brandedUrls.ig_bio || webUrl;
  const igDmUrl = brandedUrls.ig_dm || igStoryUrl;
  const threadsUrl = brandedUrls.threads || '';
  const ttAffUrl = brandedUrls.tt_aff || brandedUrls.tiktok_affiliate || webUrl;

  return [
    {
      id: `var_${campaignId}_website`,
      campaign_id: campaignId,
      channel: 'website',
      status: 'draft',
      payload: {
        product: {
          title: productName,
          subtitle:
            category === 'kitchen'
              ? 'Dụng cụ bếp'
              : category === 'supplements'
                ? 'Dinh dưỡng'
                : category === 'snacks'
                  ? 'Đồ ăn healthy'
                  : 'Dùng mỗi ngày',
          description: `${brief} — Món tủ My dùng thực tế mỗi ngày, chọn lọc kỹ cho lối sống xanh - sạch - khỏe.`,
          category,
          price,
          badge: angle === 'deal' ? 'DEAL TỐT' : 'MY PICK',
          badgeColor: 'matcha',
          kind: 'matcha',
          image: imageUrl,
          shopeeHref: webUrl,
          status: 'live',
        },
        seo_blurb_vi: `Gợi ý từ Myumminess (Trà My): ${productName} (${price}). ${brief}`,
      },
    },
    {
      id: `var_${campaignId}_facebook`,
      campaign_id: campaignId,
      channel: 'facebook',
      status: 'draft',
      payload: {
        // NOTE: Intentionally NO external Shopee link in main body to avoid Facebook reach throttling
        body:
          [
            hooks.fb(productName),
            '',
            brief,
            '',
            'Quan điểm của My vẫn vậy: ăn uống hay chăm sóc bản thân phải vui, gọn và duy trì được lâu dài mới là chân ái 💚',
            '👉 My để sẵn link Shopee chính hãng ở **bình luận đầu tiên** bên dưới cho mấy keo tiện xem giá & săn mã nha!',
            toneProfile === 'myumminess_chiba_sg'
              ? 'Mấy keo nào dùng rồi vô bình luận kể My nghe cảm nhận với nhé :))'
              : '',
          ]
            .filter(Boolean)
            .join('\n') + disclosure,
        first_comment: `Link Shopee chính hãng ${productName} My mua ở đây nha mấy keo 🛒✨:\n${fbUrl}\n(Nhớ bấm thêm voucher Shopee Video/Shopee Live cho hời hơn nữa nhé!)`,
        image_url: imageUrl || undefined,
      },
    },
    {
      id: `var_${campaignId}_instagram`,
      campaign_id: campaignId,
      channel: 'instagram',
      status: 'draft',
      payload: {
        // NOTE: IG captions don't support clickable links — drive to Story Sticker, Bio Shop, or Comment-to-DM
        caption:
          [
            hooks.ig(productName),
            '',
            brief,
            '',
            `💬 Comment "${dmKeyword}" bên dưới My gửi thẳng link Shopee chính hãng vào tin nhắn cho mấy keo nha!`,
            '🔗 Hoặc bấm link ở Bio → mục Shop (myumminess.com/Shop.html) có gom sẵn hết đồ tủ của My đó 🌿',
          ].join('\n') + disclosure,
        media_url: imageUrl || undefined,
        media_type: 'IMAGE',
        story_sticker_text: `Link ${productName} nhà My 🛒`,
        story_sticker_url: igStoryUrl,
        bio_shop_url: igBioUrl,
        dm_keyword: dmKeyword,
        dm_reply: `Cảm ơn bạn đã nhắn My nha 💚 Link Shopee chính hãng cho ${productName} ở đây nè: ${igDmUrl}`,
      },
    },
    {
      id: `var_${campaignId}_threads`,
      campaign_id: campaignId,
      channel: 'threads',
      status: 'draft',
      payload: {
        posts: [
          `${hooks.threads(productName)}\n\n${brief}\n\nLink My mua chính hãng để ngay reply bên dưới nha 👇`,
          `Link Shopee ${productName} đây nè mấy keo: ${threadsUrl}\n(${price} — nhớ áp voucher trước khi chốt đơn nha! #affiliate)`,
        ],
      },
    },
    {
      id: `var_${campaignId}_tiktok_affiliate`,
      campaign_id: campaignId,
      channel: 'tiktok_affiliate',
      status: 'draft',
      payload: {
        hook_3s: hooks.tiktok_affiliate(productName),
        script_outline_vi: [
          `0-3s: ${hooks.tiktok_affiliate(productName)}`,
          `3-15s: Quay cận cảnh cách My dùng ${productName} trong bếp/routine hằng ngày — ${brief}`,
          `15-25s: Nêu 1 điểm ưng nhất + 1 lưu ý thật lòng (tăng độ tin cậy, không nói quá).`,
          `25-30s: CTA ngắn gọn — "Link Shopee / giỏ hàng My gắn sẵn, mấy keo tham khảo nha!"`,
        ],
        caption_vi: `${productName} món tủ nhà My 🌿 ${brief} #myumminess #gocbephealthy #reviewthat #shopeeaffiliate`,
        affiliate_url: ttAffUrl,
        ready_for_dedicated_channel: true,
      },
    },
  ];
}
