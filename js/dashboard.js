/* global Chart, coreui */

/**
 * --------------------------------------------------------------------------
 * CoreUI Boostrap Admin Template
 * Licensed under MIT (https://github.com/coreui/coreui-free-bootstrap-admin-template/blob/main/LICENSE)
 * --------------------------------------------------------------------------
 */

/**
 * Dashboard (index.html). Needs js/common.js.
 *
 * Draws everything for the community picked in the header, for either its posts or its comments
 * (the Posts | Comments toggle):
 * - Stat cards with per-year sparklines
 * - Posts per Month (click a month to pin it), poster/post type doughnuts and the posts list
 */


// The community currently shown (set by showSubreddit) and whether posts or comments are shown
let current = null;
let mode = 'posts';
const isComments = () => mode === 'comments';
const NOT_AVAILABLE = 'Not available for comments yet.';

// What the charts and list count in the current mode (null: no comment data for this community)
const items = () => (isComments() ? current.comments : current.posts);
const itemWord = () => (isComments() ? 'comment' : 'post');
const modeRange = () => (isComments() ? current.commentRange : current.range);

// Shows a section's content, or its "Not available for comments yet." message
const setAvailable = (key, available) => {
  for (const element of document.querySelectorAll(`[data-mode-content="${key}"]`)) {
    element.classList.toggle('d-none', !available);
  }
  for (const element of document.querySelectorAll(`[data-mode-na="${key}"]`)) {
    element.classList.toggle('d-none', available);
  }
};

// Swaps titles and labels marked with data-comments-text / data-comments-aria
const applyModeText = () => {
  for (const element of document.querySelectorAll('[data-comments-text]')) {
    element.dataset.postsText ??= element.textContent;
    element.textContent = isComments() ? element.dataset.commentsText : element.dataset.postsText;
  }
  for (const element of document.querySelectorAll('[data-comments-aria]')) {
    element.dataset.postsAria ??= element.getAttribute('aria-label');
    element.setAttribute('aria-label', isComments() ? element.dataset.commentsAria : element.dataset.postsAria);
  }
};

// ---------------------------------------------------------------------------
// Stat cards
// ---------------------------------------------------------------------------
// Count per calendar year over a period ({start, end} as YYYY-MM-DD), including empty years
const countPerYear = (list, range) => {
  const years = [];
  for (let year = Number(range.start.slice(0, 4)); year <= Number(range.end.slice(0, 4)); year++) {
    years.push(year);
  }
  const counts = new Map(years.map(year => [year, 0]));
  for (const item of list) {
    const year = yearOf(item.time);
    counts.set(year, (counts.get(year) || 0) + 1);
  }
  return {years, counts: years.map(year => counts.get(year))};
};
const busiestOf = ({years, counts}) => {
  const index = counts.indexOf(Math.max(...counts));
  return {year: years[index], count: counts[index]};
};
const postsPerYear = community => countPerYear(community.posts, community.range);

// Reddit's comment counts come with the posts; link posts without metadata have none and add 0
const hasCommentData = community => community.posts.some(post => Number.isFinite(post.comments));
const totalComments = community => community.posts.reduce((sum, post) => sum + (Number.isFinite(post.comments) ? post.comments : 0), 0);
const patientShare = list => list.filter(item => item.who === 'Patient').length / list.length;

// Sparklines follow the CoreUI template's widget cards: line, line, area, bar.
// Line color follows the card's text color (white on maroon, dark on gold).
const sparkColor = (canvas, alpha) => {
  const rgb = getComputedStyle(canvas).color.match(/\d+/g).slice(0, 3).join(', ');
  return `rgba(${rgb}, ${alpha})`;
};
const createSparkline = (id, type, {fill = false} = {}) => {
  const canvas = document.getElementById(id);
  return new Chart(canvas, {
    type,
    data: {
      labels: [],
      datasets: [{
        label: 'Posts',
        data: [],
        borderColor: sparkColor(canvas, 0.55),
        backgroundColor: type === 'bar' || fill ? sparkColor(canvas, 0.2) : 'transparent',
        pointBackgroundColor: sparkColor(canvas, 1),
        fill,
        barPercentage: 0.6
      }]
    },
    options: {
      plugins: {
        legend: {
          display: false
        }
      },
      maintainAspectRatio: false,
      scales: {
        x: {
          display: false
        },
        y: {
          display: false,
          beginAtZero: true
        }
      },
      elements: {
        line: {
          borderWidth: fill ? 2 : 1,
          tension: 0.4
        },
        point: {
          radius: fill ? 0 : 4,
          hitRadius: 10,
          hoverRadius: 4
        }
      }
    }
  });
};
const sparklines = [
  createSparkline('card-chart1', 'line'),
  createSparkline('card-chart2', 'line'),
  createSparkline('card-chart3', 'line', {fill: true}),
  createSparkline('card-chart4', 'bar')
];

const setStat = (id, value, label) => {
  document.getElementById(id).textContent = value;
  document.getElementById(`${id}-label`).textContent = label;
};

const updateSparklines = ({years, counts}, label) => {
  for (const chart of sparklines) {
    chart.data.labels = years.map(String);
    chart.data.datasets[0].label = label;
    chart.data.datasets[0].data = counts;
    // Headroom so the line charts' points aren't clipped at the top of the card
    chart.options.scales.y.max = chart.config.type === 'line' && !chart.data.datasets[0].fill && counts.length > 0 ? Math.max(...counts) * 1.15 : undefined;
    chart.update();
  }
};

const updateStatCards = () => {
  const community = current;
  if (isComments()) {
    const {comments} = community;
    if (!comments) {
      updateSparklines({years: [], counts: []}, 'Comments');
      setStat('stat-first', 'n/a', 'Comments');
      setStat('stat-second', 'n/a', 'Comments per post');
      setStat('stat-patient-share', 'n/a', 'Patient commenters');
      setStat('stat-busiest-year', 'n/a', 'Busiest year');
      return;
    }
    const perYear = countPerYear(comments, community.commentRange);
    const busiest = busiestOf(perYear);
    updateSparklines(perYear, 'Comments');
    setStat('stat-first', comments.length.toLocaleString('en-US'), 'Comments');
    // Only comments on posts in posts.json, so the ratio matches the posts it divides by
    const onKnownPosts = comments.filter(comment => comment.post).length;
    setStat('stat-second', (onKnownPosts / community.posts.length).toFixed(1), 'Comments per post');
    setStat('stat-patient-share', community.commentsHaveWho ? formatPercent(patientShare(comments.filter(comment => comment.who))) : 'n/a', 'Patient commenters');
    setStat('stat-busiest-year', String(busiest.year), `Busiest year, ${pluralize(busiest.count, 'comment')}`);
    return;
  }

  const perYear = postsPerYear(community);
  const busiest = busiestOf(perYear);
  updateSparklines(perYear, 'Posts');
  setStat('stat-first', community.posts.length.toLocaleString('en-US'), 'Posts');

  // Collected comments (comments.json), the same count the Comments view shows. Without that file,
  // Reddit's comment counts on the posts.
  if (community.comments) {
    setStat('stat-second', community.comments.length.toLocaleString('en-US'), 'Comments');
  } else {
    setStat('stat-second', hasCommentData(community) ? totalComments(community).toLocaleString('en-US') : 'n/a', 'Comments');
  }

  setStat('stat-patient-share', formatPercent(patientShare(community.posts)), 'Patient posters');
  setStat('stat-busiest-year', String(busiest.year), `Busiest year, ${pluralize(busiest.count, 'post')}`);
};

// ---------------------------------------------------------------------------
// Main chart: posts per month, filtered by a date range. Its range also drives
// the doughnuts and the posts list.
// ---------------------------------------------------------------------------


const mainChart = new Chart(document.getElementById('main-chart'), {
  type: 'line',
  data: {
    labels: [],
    datasets: [{
      label: 'Posts',
      backgroundColor: `rgba(${coreui.Utils.getStyle('--cui-info-rgb')}, .1)`,
      borderColor: coreui.Utils.getStyle('--cui-info'),
      pointHoverBackgroundColor: '#fff',
      borderWidth: 2,
      data: [],
      fill: true,
      // Smooth curve that never overshoots below 0 between empty periods
      cubicInterpolationMode: 'monotone'
    }]
  },
  options: {
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false
      }
    },
    scales: {
      x: {
        grid: {
          color: coreui.Utils.getStyle('--cui-border-color-translucent'),
          drawOnChartArea: false
        },
        ticks: {
          color: coreui.Utils.getStyle('--cui-body-color'),
          maxRotation: 0,
          autoSkipPadding: 16
        }
      },
      y: {
        border: {
          color: coreui.Utils.getStyle('--cui-border-color-translucent')
        },
        beginAtZero: true,
        grid: {
          color: coreui.Utils.getStyle('--cui-border-color-translucent')
        },
        ticks: {
          color: coreui.Utils.getStyle('--cui-body-color'),
          maxTicksLimit: 6,
          precision: 0
        }
      }
    },
    elements: {
      point: {
        radius: 0,
        hitRadius: 10,
        hoverRadius: 4,
        hoverBorderWidth: 3
      }
    },
    // Clicking anywhere above a month pins it (see pinMonth); the nearest month along the x-axis counts
    onClick: (event, elements, chart) => {
      const [nearest] = chart.getElementsAtEventForMode(event, 'index', {intersect: false}, false);
      if (nearest) {
        pinMonth(nearest.index);
      }
    },
    onHover: (event, elements, chart) => {
      chart.canvas.style.cursor = chart.getElementsAtEventForMode(event, 'index', {intersect: false}, false).length > 0 ? 'pointer' : '';
    }
  }
});

document.documentElement.addEventListener('ColorSchemeChange', () => {
  mainChart.options.scales.x.grid.color = coreui.Utils.getStyle('--cui-border-color-translucent');
  mainChart.options.scales.x.ticks.color = coreui.Utils.getStyle('--cui-body-color');
  mainChart.options.scales.y.border.color = coreui.Utils.getStyle('--cui-border-color-translucent');
  mainChart.options.scales.y.grid.color = coreui.Utils.getStyle('--cui-border-color-translucent');
  mainChart.options.scales.y.ticks.color = coreui.Utils.getStyle('--cui-body-color');
  mainChart.update();
});

// ---------------------------------------------------------------------------
// Poster type / post type doughnuts (follow the line chart's date range)
// ---------------------------------------------------------------------------

// Builds one doughnut with its legend table; returns update(order, colors, counts, itemCount, word, {sample}) → total counted.
// sample: the counts cover only the labeled sample, so the center says "labeled comments" (the
// section subtitle says it's a sample).
const createBreakdown = prefix => {
  const legend = document.getElementById(`${prefix}-legend`);
  const center = document.getElementById(`${prefix}-center`);
  const chart = new Chart(document.getElementById(`${prefix}-chart`), {
    type: 'doughnut',
    data: {
      labels: [],
      datasets: [{
        data: [],
        backgroundColor: [],
        borderColor: '#fff',
        borderWidth: 2,
        hoverOffset: 4
      }]
    },
    options: {
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          display: false
        },
        tooltip: doughnutTooltipOptions({
          label: context => {
            const total = context.dataset.data.reduce((sum, count) => sum + count, 0);
            return `${context.label}: ${context.parsed} (${formatPercent(context.parsed / total)})`;
          }
        })
      }
    }
  });

  return (order, colors, counts, itemCount, word, {sample = false} = {}) => {
    const rows = order.map(name => ({name, count: counts.get(name) || 0}));
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    chart.data.labels = order;
    chart.data.datasets[0].backgroundColor = order.map(name => colors.get(name));
    chart.data.datasets[0].data = rows.map(row => row.count);
    chart.update();

    // "850" / "labeled" / "comments" on separate lines, so the words fit inside the hole
    const noun = itemCount === 1 ? word : `${word}s`;
    center.replaceChildren(createElement('strong', '', itemCount.toLocaleString('en-US')),
      ...(sample ? [createElement('span', '', 'labeled')] : []), createElement('span', '', noun));

    const legendRows = rows.filter(row => row.count > 0).map(row => {
      const tr = createElement('tr');
      const name = createElement('td');
      name.append(swatch(colors.get(row.name)), row.name);
      tr.append(name, createElement('td', 'num', String(row.count)), createElement('td', 'num text-body-secondary', formatPercent(row.count / total)));
      return tr;
    });
    if (legendRows.length === 0) {
      const tr = createElement('tr');
      tr.append(createElement('td', 'text-body-secondary', `No ${sample ? 'labeled ' : ''}${word}s in this range.`));
      legendRows.push(tr);
    }
    const tbody = createElement('tbody');
    tbody.append(...legendRows);
    legend.replaceChildren(tbody);
    return total;
  };
};

const updateWhoBreakdown = createBreakdown('who');
const updateWhatBreakdown = createBreakdown('what');
const breakdownSubtitle = document.getElementById('breakdown-subtitle');

// Poster/post type doughnuts for the posts or comments in range. Comments only get a doughnut
// when they carry that label ("who" / "what"); otherwise it says it's not available.
const updateBreakdowns = (list, from, to) => {
  const word = itemWord();
  const hasWho = !isComments() || current.commentsHaveWho;
  const hasWhat = !isComments() || current.commentsHaveWhat;
  setAvailable('who', hasWho);
  setAvailable('what', hasWhat);

  // Only a sample of comments is labeled, so comment doughnuts count that sample
  const whoList = isComments() ? list.filter(item => item.who) : list;
  const whatList = isComments() ? list.filter(item => item.what.length > 0) : list;
  const whoCounts = new Map();
  const whatCounts = new Map();
  for (const item of list) {
    if (item.who) {
      whoCounts.set(item.who, (whoCounts.get(item.who) || 0) + 1);
    }
    for (const what of item.what) {
      whatCounts.set(what, (whatCounts.get(what) || 0) + 1);
    }
  }
  if (hasWho) {
    updateWhoBreakdown(...(isComments() ? [current.commentWhoOrder, current.commentWhoColors] : [current.whoOrder, current.whoColors]), whoCounts, whoList.length, word, {sample: isComments()});
  }
  if (hasWhat) {
    updateWhatBreakdown(...(isComments() ? [current.commentWhatOrder, current.commentWhatColors] : [current.whatOrder, current.whatColors]), whatCounts, whatList.length, word, {sample: isComments()});
  }
  const labeled = list.filter(item => item.who || item.what.length > 0).length;
  breakdownSubtitle.textContent = isComments() ?
    `${formatRange(from, to)}, ${pluralize(labeled, 'labeled comment')} (sample) of ${pluralize(list.length, word)}` :
    `${formatRange(from, to)}, ${pluralize(list.length, word)}`;
};

// ---------------------------------------------------------------------------
// List of posts or comments: 5 per page, filterable (follows the line chart's date range)
// ---------------------------------------------------------------------------
const POSTS_PER_PAGE = 5;
const COMMENT_PREVIEW_LENGTH = 400;
const postsList = document.getElementById('posts-list');
const postsSummary = document.getElementById('posts-summary');
const postsPageInfo = document.getElementById('posts-page-info');
const postsPagination = document.getElementById('posts-pagination');
const postsWhoSelect = document.getElementById('posts-who');
const postsWhatSelect = document.getElementById('posts-what');
const postsState = {inRange: [], page: 1, expanded: new Set()};

// Refills a filter dropdown with categories under an "All ..." option; no categories disables it
const setFilterOptions = (select, allLabel, names) => {
  select.replaceChildren(new Option(allLabel, ''));
  for (const name of names) {
    select.add(new Option(name, name));
  }
  select.value = '';
  select.disabled = names.length === 0;
};

const updateFilters = () => {
  if (isComments()) {
    // Only the types the comments actually use
    const used = new Set(current.comments?.flatMap(comment => [comment.who, ...comment.what]) ?? []);
    setFilterOptions(postsWhoSelect, 'All commenter types', current.commentWhoOrder.filter(name => used.has(name)));
    setFilterOptions(postsWhatSelect, 'All comment types', current.commentWhatOrder.filter(name => used.has(name)));
  } else {
    setFilterOptions(postsWhoSelect, 'All poster types', current.whoOrder);
    setFilterOptions(postsWhatSelect, 'All post types', current.whatOrder);
  }
};

const postBadge = (label, variant) => createElement('span', `badge text-bg-${variant}`, label);
const shorten = text => (text.length > COMMENT_PREVIEW_LENGTH ? `${text.slice(0, COMMENT_PREVIEW_LENGTH).trimEnd()}…` : text);
const scoreText = score => (Number.isFinite(score) ? pluralize(score, 'point') : '');

// Reddit links only; anything else stays plain text
const linkIfReddit = (element, url) => {
  if (/^https:\/\/(www\.)?reddit\.com\//.test(url ?? '')) {
    element.href = url;
    element.target = '_blank';
    element.rel = 'noopener noreferrer';
  }
  return element;
};

const itemMeta = item => {
  const meta = createElement('div', 'd-flex flex-wrap align-items-center gap-2 small text-body-secondary my-1');
  meta.append(createElement('span', '', formatDate(item.time, SHORT_DATE)));
  if (item.who) {
    meta.append(postBadge(item.who, 'primary'));
  }
  meta.append(...item.what.map(what => postBadge(what, 'info')));
  return meta;
};

// A post's comments as a thread: replies sit under the comment they answer
const commentThread = post => {
  const comments = current.commentsByPost.get(post.id) ?? [];
  const ids = new Set(comments.map(comment => comment.id).filter(Boolean));
  const replies = new Map();
  for (const comment of comments) {
    const parent = comment.parent_id && ids.has(comment.parent_id) ? comment.parent_id : null;
    if (!replies.has(parent)) {
      replies.set(parent, []);
    }
    replies.get(parent).push(comment);
  }
  const renderLevel = (parent, depth) => {
    // Indent replies, but stop indenting after a few levels so deep threads stay readable
    const list = createElement('ul', `list-unstyled mb-0${depth > 0 && depth <= 4 ? ' ms-3' : ''}`);
    for (const comment of replies.get(parent) ?? []) {
      const item = createElement('li', 'mt-2');
      item.append(itemMeta(comment), createElement('div', '', comment.body ?? ''));
      const score = scoreText(comment.score);
      if (score) {
        item.append(createElement('div', 'small text-body-secondary', score));
      }
      if (comment.id && replies.has(comment.id)) {
        item.append(renderLevel(comment.id, depth + 1));
      }
      list.append(item);
    }
    return list;
  };
  const thread = renderLevel(null, 0);
  thread.id = `comments-${post.id}`;
  return thread;
};

const postItem = post => {
  const item = createElement('li', 'list-group-item py-3');
  item.append(linkIfReddit(createElement('a', 'post-title', post.title || '(untitled post)'), post.url), itemMeta(post));
  if (post.snippet) {
    item.append(createElement('p', 'mb-1', post.snippet));
  }
  const score = scoreText(post.score);
  if (score) {
    item.append(createElement('div', 'small text-body-secondary', score));
  }

  // "View comments" only when this post has comments in the data
  const commentCount = current.commentsByPost.get(post.id)?.length ?? 0;
  if (commentCount > 0) {
    const expanded = postsState.expanded.has(post.id);
    const toggle = createElement('button', 'btn btn-link btn-sm p-0 mt-1', expanded ? 'Hide comments' : `View comments (${commentCount})`);
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-controls', `comments-${post.id}`);
    toggle.addEventListener('click', () => {
      if (postsState.expanded.has(post.id)) {
        postsState.expanded.delete(post.id);
      } else {
        postsState.expanded.add(post.id);
      }
      item.replaceWith(postItem(post));
    });
    item.append(createElement('div'));
    item.lastChild.append(toggle);
    if (expanded) {
      item.append(commentThread(post));
    }
  }
  return item;
};

const commentItem = comment => {
  const item = createElement('li', 'list-group-item py-3');
  item.append(itemMeta(comment), createElement('p', 'mb-1', shorten(comment.body ?? '')));
  const footer = createElement('div', 'small text-body-secondary');
  const score = scoreText(comment.score);
  if (comment.post) {
    footer.append(score ? `${score}, on ` : 'On ', linkIfReddit(createElement('a', '', comment.post.title || '(untitled post)'), comment.post.url));
  } else {
    footer.append(score ? `${score}, on a post that isn't in this data` : 'On a post that isn\'t in this data');
  }
  item.append(footer);
  return item;
};

// Page numbers to show: first, last, and the current page's neighbours, with gaps marked null
const visiblePages = (currentPage, count) => {
  const pages = [...new Set([1, currentPage - 1, currentPage, currentPage + 1, count])]
    .filter(page => page >= 1 && page <= count)
    .sort((a, b) => a - b);
  const withGaps = [];
  for (const [index, page] of pages.entries()) {
    if (index > 0 && page - pages[index - 1] > 1) {
      withGaps.push(null);
    }
    withGaps.push(page);
  }
  return withGaps;
};

const pageItem = (label, page, {active = false, disabled = false, ariaLabel = ''} = {}) => {
  const item = createElement('li', `page-item${active ? ' active' : ''}${disabled ? ' disabled' : ''}`);
  const button = createElement('button', 'page-link', label);
  button.type = 'button';
  button.disabled = disabled;
  if (ariaLabel) {
    button.setAttribute('aria-label', ariaLabel);
  }
  if (active) {
    button.setAttribute('aria-current', 'page');
  }
  button.addEventListener('click', () => {
    postsState.page = page;
    renderPosts();
  });
  item.append(button);
  return item;
};

const renderPagination = pageCount => {
  if (pageCount <= 1) {
    postsPagination.replaceChildren();
    return;
  }
  const {page} = postsState;
  const pageItems = [pageItem('‹', page - 1, {disabled: page === 1, ariaLabel: 'Previous page'})];
  for (const number of visiblePages(page, pageCount)) {
    if (number === null) {
      const gap = createElement('li', 'page-item disabled');
      gap.append(createElement('span', 'page-link', '…'));
      pageItems.push(gap);
    } else {
      pageItems.push(pageItem(String(number), number, {active: number === page, ariaLabel: `Page ${number}`}));
    }
  }
  pageItems.push(pageItem('›', page + 1, {disabled: page === pageCount, ariaLabel: 'Next page'}));
  postsPagination.replaceChildren(...pageItems);
};

function renderPosts() {
  const who = postsWhoSelect.value;
  const what = postsWhatSelect.value;
  const word = itemWord();
  const matches = postsState.inRange.filter(item => (!who || item.who === who) && (!what || item.what.includes(what)));
  const pageCount = Math.max(1, Math.ceil(matches.length / POSTS_PER_PAGE));
  postsState.page = Math.min(Math.max(postsState.page, 1), pageCount);

  const start = (postsState.page - 1) * POSTS_PER_PAGE;
  const pageMatches = matches.slice(start, start + POSTS_PER_PAGE);
  postsList.replaceChildren(...(pageMatches.length > 0 ?
    pageMatches.map(item => (isComments() ? commentItem(item) : postItem(item))) :
    [createElement('li', 'list-group-item py-4 text-center text-body-secondary', `No ${word}s match these filters in this date range.`)]));

  postsPageInfo.textContent = matches.length > 0 ?
    `Showing ${start + 1} to ${start + pageMatches.length} of ${pluralize(matches.length, word)}` :
    '';
  renderPagination(pageCount);
}

for (const select of [postsWhoSelect, postsWhatSelect]) {
  select.addEventListener('change', () => {
    postsState.page = 1;
    renderPosts();
  });
}

const updatePostsList = (list, from, to) => {
  postsState.inRange = [...list].reverse(); // newest first
  postsState.page = 1;
  postsSummary.textContent = `${formatRange(from, to)}, newest first`;
  renderPosts();
};

const mainChartSubtitle = document.getElementById('main-chart-subtitle');
const pinText = document.getElementById('main-chart-pin-text');
const unpinButton = document.getElementById('main-chart-unpin');
const PIN_HINT = 'Click a month in the chart to show only that month below.';
const DAY = 24 * 60 * 60 * 1000;

// The chart's date range, its months (UTC month starts, one per point) and the pinned month, if any.
// A pinned month narrows the doughnuts and the list to that month; the chart keeps the whole range.
const mainState = {from: null, to: null, months: [], pinned: null};

// Doughnuts and list for the chosen range, or for the pinned month within it
const updateBelowChart = () => {
  const {from, to, months, pinned} = mainState;
  const start = pinned === null ? from : Math.max(from, pinned);
  const end = pinned === null ? to : Math.min(to, nextMonth(pinned) - DAY);
  const list = items().filter(item => item.time >= start && item.time <= end);
  updateBreakdowns(list, start, end);
  updatePostsList(list, start, end);

  // Mark the pinned month with a maroon point; otherwise points only show for very short ranges
  const dataset = mainChart.data.datasets[0];
  const pinnedIndex = months.indexOf(pinned);
  const baseRadius = months.length < 3 ? 4 : 0;
  dataset.pointRadius = months.map((month, index) => (index === pinnedIndex ? 6 : baseRadius));
  dataset.pointBackgroundColor = months.map((month, index) => (index === pinnedIndex ? coreui.Utils.getStyle('--cui-primary') : coreui.Utils.getStyle('--cui-info')));
  dataset.pointBorderColor = dataset.pointBackgroundColor;
  mainChart.update();

  pinText.textContent = pinned === null ? PIN_HINT : `Showing ${formatDate(pinned, MONTH_YEAR)} only.`;
  unpinButton.classList.toggle('d-none', pinned === null);
};

// Clicking the pinned month again unpins it
function pinMonth(index) {
  const month = mainState.months[index];
  mainState.pinned = mainState.pinned === month ? null : month;
  updateBelowChart();
}

const unpinMonth = () => {
  mainState.pinned = null;
};

unpinButton.addEventListener('click', () => {
  unpinMonth();
  updateBelowChart();
});

const mainRange = createDateRange('main-chart', (from, to) => {
  const list = items();
  const word = itemWord();
  const {labels, counts} = countPostsPerMonth(list, from, to);
  const total = counts.reduce((sum, count) => sum + count, 0);
  mainChart.data.labels = labels;
  mainChart.data.datasets[0].label = isComments() ? 'Comments' : 'Posts';
  mainChart.data.datasets[0].data = counts;
  mainChartSubtitle.textContent = `${current.display_name}, ${formatRange(from, to)}, ${pluralize(total, word)}`;

  mainState.from = from;
  mainState.to = to;
  mainState.months = [];
  for (let month = monthStart(from); month <= to; month = nextMonth(month)) {
    mainState.months.push(month);
  }
  // A pinned month stays pinned while it's still in the range (also across Posts | Comments)
  if (!mainState.months.includes(mainState.pinned)) {
    unpinMonth();
  }
  updateBelowChart();
});

// Comments view for a community without comment data: every section says so
const showCommentsNotAvailable = () => {
  for (const key of ['main', 'who', 'what']) {
    setAvailable(key, false);
  }
  mainChartSubtitle.textContent = current.display_name;
  breakdownSubtitle.textContent = '';
  postsSummary.textContent = '';
  postsPageInfo.textContent = '';
  postsPagination.replaceChildren();
  postsList.replaceChildren(createElement('li', 'list-group-item py-4 text-body-secondary', NOT_AVAILABLE));
};

// ---------------------------------------------------------------------------
// Header: community dropdown, Posts | Comments toggle and subtitle
// ---------------------------------------------------------------------------
const subredditSelect = document.getElementById('subreddit-select');
const loaded = new Map(); // name → community data

// Redraws everything for the current community and mode. keepValues keeps the chosen date
// range (used when only the Posts | Comments toggle changed).
const render = ({keepValues = false} = {}) => {
  applyModeText();
  updateStatCards();
  postsState.expanded.clear();
  updateFilters();
  if (items()) {
    setAvailable('main', true);
    mainRange.setBounds(modeRange(), {keepValues});
  } else {
    showCommentsNotAvailable();
  }
};

const showSubreddit = name => {
  current = loaded.get(name);
  unpinMonth();
  render();
};

subredditSelect.addEventListener('change', () => showSubreddit(subredditSelect.value));

for (const radio of document.querySelectorAll('input[name="view-mode"]')) {
  radio.addEventListener('change', () => {
    mode = radio.value;
    if (current) {
      render({keepValues: true});
    }
  });
}

const init = async () => {
  const data = await loadCommunities({comments: true});
  const first = fillCommunitySelect(subredditSelect, data);
  if (!first) {
    return;
  }
  for (const [name, community] of data.loaded) {
    loaded.set(name, community);
  }

  const communities = [...loaded.values()];
  const start = Math.min(...communities.map(community => community.start));
  const end = Math.max(...communities.map(community => community.end));
  document.getElementById('page-subtitle').textContent =
    `Reddit posts from rare-disease communities, ${formatDate(start, MONTH_YEAR)} to ${formatDate(end, MONTH_YEAR)}`;

  // The browser may restore the toggle after a reload, so start from whichever button is checked
  mode = document.querySelector('input[name="view-mode"]:checked')?.value ?? 'posts';
  showSubreddit(first.name);
  highlightCurrentSection();
};

// ---------------------------------------------------------------------------
// Sidebar jump links: highlight the section in view
// ---------------------------------------------------------------------------
const sectionLinks = [...document.querySelectorAll('[data-section-link]')];
const sectionTargets = sectionLinks.map(link => document.querySelector(link.getAttribute('href')));

function highlightCurrentSection() {
  // The current section is the last one whose top has scrolled past a line just below where the
  // jump links leave a section (or the last section, once the page is scrolled to the bottom).
  const CURRENT_LINE = 160; // px from the top of the window; sections land just below the sticky header
  const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  let currentIndex = 0;
  for (const [index, target] of sectionTargets.entries()) {
    if (target.getBoundingClientRect().top <= CURRENT_LINE) {
      currentIndex = index;
    }
  }
  if (atBottom) {
    currentIndex = sectionTargets.length - 1;
  }
  for (const [index, link] of sectionLinks.entries()) {
    link.classList.toggle('is-current', index === currentIndex);
    if (index === currentIndex) {
      link.setAttribute('aria-current', 'location');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

window.addEventListener('scroll', highlightCurrentSection, {passive: true});
window.addEventListener('resize', highlightCurrentSection);
highlightCurrentSection();

// On small screens the sidebar covers the page, so close it after jumping to a section
for (const link of sectionLinks) {
  link.addEventListener('click', () => {
    if (window.matchMedia('(max-width: 991.98px)').matches) {
      coreui.Sidebar.getInstance(document.querySelector('#sidebar'))?.hide();
    }
  });
}

init();
