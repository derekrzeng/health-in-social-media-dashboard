/* global Chart, coreui */

/**
 * --------------------------------------------------------------------------
 * CoreUI Boostrap Admin Template
 * Licensed under MIT (https://github.com/coreui/coreui-free-bootstrap-admin-template/blob/main/LICENSE)
 * --------------------------------------------------------------------------
 */

/**
 * Compare Communities (compare.html). Needs js/common.js.
 */

// ---------------------------------------------------------------------------
// Compare Communities: every ready community side by side, as shares of its own posts or
// comments (the communities differ a lot in size). Its date range filters every chart and the table
// except the two topic sections (Topics Across Communities, r/kallmann_syndrome vs. Focus Groups), which show fixed BERTopic analyses.
// ---------------------------------------------------------------------------
const MIN_POSTS_PER_YEAR = 10; // fewer posts than this in a year: the trend line leaves a gap
const compareState = {communities: [], colors: new Map(), from: null, to: null};
const compareSubtitle = document.getElementById('compare-subtitle');
const compareTrendSelect = document.getElementById('compare-trend-type');

const borderColor = () => coreui.Utils.getStyle('--cui-border-color-translucent');
const bodyColor = () => coreui.Utils.getStyle('--cui-body-color');
const listFormat = new Intl.ListFormat('en-US', {style: 'long', type: 'conjunction'});
const inRange = (list, from, to) => list.filter(item => item.time >= from && item.time <= to);
const percentTick = value => `${value}%`;
const compareLegend = () => ({position: 'top', align: 'end', labels: {color: bodyColor(), boxWidth: 16}});

// Each community keeps one color in every comparison chart, by its place in data/subreddits.json
const communityColors = communities => new Map(communities.map((community, index) =>
  [community.name, CATEGORY_COLORS[index] || NEUTRAL_COLOR]));

// "r/a: 696 posts and r/b: 1,106 posts"
const perCommunity = (entries, word) =>
  listFormat.format(entries.map(({community, count}) => `${community.display_name}: ${pluralize(count, word)}`));

// Doughnuts, one per community, drawn like the Dashboard's (same category colors, count in the
// center), with one legend table: a row per category and a percentage column per community.
// size: the doughnut's width and height in px. Returns update(lists, order, colors, categoriesOf, word).
const createCompareDonuts = (prefix, {size}) => {
  const donutsElement = document.getElementById(`${prefix}-donuts`);
  const legend = document.getElementById(`${prefix}-legend`);
  const donuts = new Map(); // community name → {element, chart, center}

  const donutFor = community => {
    if (donuts.has(community.name)) {
      return donuts.get(community.name);
    }
    const element = createElement('div', 'text-center');
    const name = createElement('div', 'mb-2', community.display_name);
    const wrapper = createElement('div', 'breakdown-donut');
    wrapper.style.width = `${size}px`;
    wrapper.style.height = `${size}px`;
    // The canvas gets its own parent so the tooltip doesn't take over the center count
    const chartElement = createElement('div', 'breakdown-donut-chart');
    const canvas = createElement('canvas');
    canvas.setAttribute('aria-describedby', legend.id);
    canvas.setAttribute('aria-label', community.display_name);
    chartElement.append(canvas);
    const center = createElement('div', 'breakdown-donut-center');
    wrapper.append(chartElement, center);
    element.append(name, wrapper);
    const chart = new Chart(canvas, {
      type: 'doughnut',
      data: {labels: [], datasets: [{data: [], backgroundColor: [], borderColor: '#fff', borderWidth: 2, hoverOffset: 4}]},
      options: {
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: {display: false},
          tooltip: doughnutTooltipOptions({
            label: context => {
              const total = context.dataset.data.reduce((sum, count) => sum + count, 0);
              return `${context.label}: ${context.parsed} (${formatPercent(context.parsed / total)})`;
            }
          })
        }
      }
    });
    const donut = {element, chart, center};
    donuts.set(community.name, donut);
    return donut;
  };

  return (lists, order, colors, categoriesOf, word) => {
    const counted = lists.map(({community, list}) => {
      const counts = new Map();
      for (const item of list) {
        for (const name of categoriesOf(item)) {
          counts.set(name, (counts.get(name) || 0) + 1);
        }
      }
      // Like the Dashboard, shares are of the labels counted (a few posts have two post types)
      const labelTotal = [...counts.values()].reduce((sum, count) => sum + count, 0);
      return {community, itemCount: list.length, counts, labelTotal};
    });
    const names = order.filter(name => counted.some(({counts}) => counts.has(name)));

    donutsElement.replaceChildren(...counted.map(({community, itemCount, counts}) => {
      const donut = donutFor(community);
      donut.chart.data.labels = names;
      donut.chart.data.datasets[0].data = names.map(name => counts.get(name) || 0);
      donut.chart.data.datasets[0].backgroundColor = names.map(name => colors.get(name));
      donut.chart.update();
      donut.center.replaceChildren(
        createElement('strong', '', itemCount.toLocaleString('en-US')),
        createElement('span', '', itemCount === 1 ? word : `${word}s`)
      );
      return donut.element;
    }));

    const head = createElement('thead');
    const headRow = createElement('tr');
    headRow.append(createElement('th', '', ''), ...counted.map(({community}) => {
      const th = createElement('th', 'num fw-normal text-body-secondary');
      th.scope = 'col';
      // Let long names break after "_" (r/kallmann_ / syndrome) on narrow screens
      for (const [index, part] of community.display_name.split(/(?<=_)/).entries()) {
        th.append(...(index > 0 ? [createElement('wbr')] : []), part);
      }
      return th;
    }));
    head.append(headRow);
    const body = createElement('tbody');
    body.append(...names.map(name => {
      const tr = createElement('tr');
      const label = createElement('th', 'fw-normal');
      label.scope = 'row';
      label.append(swatch(colors.get(name)), name);
      tr.append(label, ...counted.map(({counts, labelTotal}) =>
        createElement('td', 'num', formatPercent((counts.get(name) || 0) / labelTotal))));
      return tr;
    }));
    legend.replaceChildren(head, body);
  };
};

const updateCompareWhat = createCompareDonuts('compare-what', {size: 210});
const updateCompareWho = createCompareDonuts('compare-who', {size: 210});
const updateCompareCommentWhat = createCompareDonuts('compare-comment-what', {size: 240});

// Line charts across communities: one line per community, gaps where there's no value
const createCompareLines = ({points, tooltipLabel}) => new Chart(document.getElementById(points.id), {
  type: 'line',
  data: {labels: [], datasets: []},
  options: {
    maintainAspectRatio: false,
    spanGaps: false,
    plugins: {
      legend: compareLegend(),
      tooltip: {
        callbacks: {
          label: tooltipLabel
        }
      }
    },
    scales: {
      x: {
        grid: {color: borderColor(), drawOnChartArea: false},
        ticks: {color: bodyColor(), maxRotation: 0, autoSkipPadding: 16}
      },
      y: {
        beginAtZero: true,
        border: {color: borderColor()},
        grid: {color: borderColor()},
        ticks: {color: bodyColor(), maxTicksLimit: 6, callback: percentTick}
      }
    },
    elements: {
      line: {borderWidth: 2},
      point: {radius: points.radius, hitRadius: 10, hoverRadius: 5}
    }
  }
});

const compareTrendChart = createCompareLines({
  points: {id: 'compare-trend-chart', radius: 4},
  tooltipLabel: context => {
    const {label, counts, totals} = context.dataset;
    return `${label}: ${formatPercent(context.parsed.y / 100)} (${counts[context.dataIndex].toLocaleString('en-US')} of ${pluralize(totals[context.dataIndex], 'post')})`;
  }
});

const compareActivityChart = createCompareLines({
  points: {id: 'compare-activity-chart', radius: 0},
  tooltipLabel: context => {
    const {label, counts} = context.dataset;
    return `${label}: ${context.parsed.y.toFixed(1)}% (${pluralize(counts[context.dataIndex], 'post')})`;
  }
});

// Share of each community's posts with the chosen post type, per calendar year
const updateCompareTrend = () => {
  const {communities, from, to} = compareState;
  const type = compareTrendSelect.value;
  const years = [];
  for (let year = yearOf(from); year <= yearOf(to); year++) {
    years.push(year);
  }
  compareTrendChart.data.labels = years.map(String);
  compareTrendChart.data.datasets = communities.map(community => {
    const posts = inRange(community.posts, from, to);
    const totals = years.map(year => posts.filter(post => yearOf(post.time) === year).length);
    const counts = years.map(year => posts.filter(post => yearOf(post.time) === year && post.what.includes(type)).length);
    const color = compareState.colors.get(community.name);
    return {
      label: community.display_name,
      borderColor: color,
      backgroundColor: color,
      data: totals.map((total, index) => (total >= MIN_POSTS_PER_YEAR ? (counts[index] / total) * 100 : null)),
      counts,
      totals
    };
  });
  compareTrendChart.update();
  document.getElementById('compare-trend-subtitle').textContent =
    `Share of each community's posts that are ${type}, per year, ${formatRange(from, to)}. Years with <${MIN_POSTS_PER_YEAR} posts are left out.`;
};
compareTrendSelect.addEventListener('change', updateCompareTrend);

// Posts per month as a share of the community's posts in range. Months outside a community's
// own data period are left empty rather than shown as 0.
const updateCompareActivity = (from, to) => {
  const {communities} = compareState;
  let labels = [];
  compareActivityChart.data.datasets = communities.map(community => {
    const perMonth = countPostsPerMonth(community.posts, from, to);
    labels = perMonth.labels;
    const total = perMonth.counts.reduce((sum, count) => sum + count, 0);
    const color = compareState.colors.get(community.name);
    let month = monthStart(from);
    const data = perMonth.counts.map(count => {
      const covered = nextMonth(month) > community.start && month <= community.end;
      month = nextMonth(month);
      return covered && total > 0 ? (count / total) * 100 : null;
    });
    return {
      label: community.display_name,
      borderColor: color,
      backgroundColor: color,
      cubicInterpolationMode: 'monotone',
      data,
      counts: perMonth.counts
    };
  });
  compareActivityChart.data.labels = labels;
  compareActivityChart.update();
  document.getElementById('compare-activity-subtitle').textContent =
    `Posts per month as a share of each community's posts from ${formatRange(from, to)}`;
};

const updateCompareTable = (from, to) => {
  const rows = compareState.communities.map(community => {
    const posts = inRange(community.posts, from, to);
    const comments = community.comments ? inRange(community.comments, from, to) : null;
    const labeled = comments?.filter(comment => comment.who || comment.what.length > 0).length;
    const times = [...posts, ...(comments ?? [])].map(item => item.time);
    const tr = createElement('tr');
    const name = createElement('th', 'fw-normal');
    name.scope = 'row';
    name.append(swatch(compareState.colors.get(community.name)), community.display_name);
    tr.append(
      name,
      createElement('td', 'text-end', posts.length.toLocaleString('en-US')),
      createElement('td', 'text-end', comments ? comments.length.toLocaleString('en-US') : 'n/a'),
      createElement('td', 'text-end', comments ? labeled.toLocaleString('en-US') : 'n/a'),
      createElement('td', '', times.length > 0 ? formatRange(Math.min(...times), Math.max(...times)) : 'No data in this range')
    );
    return tr;
  });
  document.querySelector('#compare-table tbody').replaceChildren(...rows);
  document.getElementById('compare-table-subtitle').textContent = `Posts and comments from ${formatRange(from, to)}`;
};

const updateCompare = (from, to) => {
  const {communities} = compareState;
  compareState.from = from;
  compareState.to = to;
  compareSubtitle.textContent = `${listFormat.format(communities.map(community => community.display_name))}, ${formatRange(from, to)}`;

  // Post type and poster type: share of each community's posts in range
  const postLists = communities
    .map(community => ({community, list: inRange(community.posts, from, to)}))
    .filter(({list}) => list.length > 0);
  const whatOrder = unique(communities.flatMap(community => community.whatOrder));
  const whoOrder = unique(communities.flatMap(community => community.whoOrder));
  updateCompareWhat(postLists, whatOrder, colorsFor(whatOrder), post => post.what, 'post');
  updateCompareWho(postLists, whoOrder, colorsFor(whoOrder), post => [post.who], 'post');
  document.getElementById('compare-types-subtitle').textContent = postLists.length > 0 ?
    `Share of each community's posts from ${formatRange(from, to)} (${perCommunity(postLists.map(({community, list}) => ({community, count: list.length})), 'post')})` :
    `No posts from ${formatRange(from, to)}`;

  // Comment type: only the labeled sample has comment types
  const commentLists = communities
    .map(community => ({community, list: inRange(community.comments ?? [], from, to).filter(comment => comment.what.length > 0)}))
    .filter(({list}) => list.length > 0);
  const commentOrder = unique(communities.flatMap(community => (community.commentsHaveWhat ? community.commentWhatOrder : [])));
  const hasComments = commentLists.length > 0;
  document.getElementById('compare-comment-what-content').classList.toggle('d-none', !hasComments);
  const commentsEmpty = document.getElementById('compare-comments-empty');
  commentsEmpty.classList.toggle('d-none', hasComments);
  commentsEmpty.textContent = hasComments ? '' : `No labeled comments from ${formatRange(from, to)}.`;
  if (hasComments) {
    updateCompareCommentWhat(commentLists, commentOrder, colorsFor(commentOrder), comment => comment.what, 'labeled comment');
  }
  const sizes = unique(commentLists.map(({list}) => list.length));
  const missing = communities.filter(community => !commentLists.some(entry => entry.community === community));
  let commentsSubtitle = sizes.length === 1 ?
    `Labeled comment sample, n = ${sizes[0].toLocaleString('en-US')} per community, ${formatRange(from, to)}` :
    `Labeled comment sample (${perCommunity(commentLists.map(({community, list}) => ({community, count: list.length})), 'comment')}), ${formatRange(from, to)}`;
  if (hasComments && missing.length > 0) {
    commentsSubtitle += `. No labeled comments for ${listFormat.format(missing.map(community => community.display_name))}.`;
  }
  document.getElementById('compare-comments-subtitle').textContent = hasComments ? commentsSubtitle : '';

  updateCompareTrend();
  updateCompareActivity(from, to);
  updateCompareTable(from, to);
};

// ---------------------------------------------------------------------------
// Topics Across Communities (data/topics/topics.json, built by scripts/build_topics.py): one
// chart per group of topics, one row per topic with a dot for each community's share joined by
// a line. Every group uses the same x axis and label width so the rows line up.
// ---------------------------------------------------------------------------
const TOPIC_ROW_HEIGHT = 34;
const TOPIC_LABEL_WIDTH = 210; // minimum; widened to fit the longest label
const formatPoints = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value * 100).toFixed(1)}`;

const renderTopics = (data, subreddits) => {
  const names = new Map(subreddits.map(subreddit => [subreddit.name, subreddit.display_name]));
  const nameOf = community => names.get(community) ?? community;
  const colorOf = community => compareState.colors.get(community) ?? NEUTRAL_COLOR;
  const {minuend, subtrahend} = data.diff;
  const details = topic => [
    `Difference (${nameOf(minuend)} minus ${nameOf(subtrahend)}, adjusted for length and post vs. comment): ` +
      `${formatPoints(topic.diff)} points (90% CI ${formatPoints(topic.ci90[0])} to ${formatPoints(topic.ci90[1])})`,
    `Keywords: ${topic.keywords.join(', ')}`
  ];

  const outliers = Object.values(data.outlier_share);
  const outlierShare = outliers.reduce((sum, share) => sum + share, 0) / outliers.length;
  document.getElementById('compare-topics-subtitle').textContent =
    'One BERTopic model fit on posts and comments from both communities, with condition names masked. ' +
    `About ${Math.round(outlierShare * 10) * 10}% of posts and comments fit no topic and aren't shown.`;
  document.getElementById('compare-topics-equal').textContent = data.equal_rate_topics === 0 ?
    'No topic was shown to be discussed at equal rates in both communities.' :
    `${pluralize(data.equal_rate_topics, 'topic')} ${data.equal_rate_topics === 1 ? 'was' : 'were'} shown to be discussed at equal rates in both communities.`;

  drawTopicGroups({
    legend: document.getElementById('compare-topics-legend'),
    container: document.getElementById('compare-topics-groups'),
    groups: data.groups,
    series: data.communities.map(community => ({key: community, label: nameOf(community), color: colorOf(community)})),
    details,
    axisTitle: 'Share of held-out posts and comments'
  });
};

// Draws a legend and one dot chart per group of topics: a row per topic with a dot for each series'
// share (topic.shares[series.key], 0 to 1) joined by a line. Every group uses the same x axis and
// label width so the rows line up. details(topic) gives the extra tooltip lines.
const drawTopicGroups = ({legend, container, groups, series, details, axisTitle, labelOf = topic => topic.label}) => {
  legend.replaceChildren(...series.map(({label, color}) => {
    const item = createElement('span');
    item.append(swatch(color), label);
    return item;
  }));

  // Same x axis for every group: 0 to just past the largest share, rounded up to a whole percent
  const allTopics = groups.flatMap(group => group.topics);
  const xMax = Math.ceil((Math.max(...allTopics.flatMap(topic => Object.values(topic.shares))) * 100) + 0.25);

  // Same label width for every group: wide enough for the longest label in the tick font
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = `${Chart.defaults.font.size}px ${Chart.defaults.font.family}`;
  const labelWidth = Math.max(TOPIC_LABEL_WIDTH,
    Math.ceil(Math.max(...allTopics.map(topic => measure.measureText(labelOf(topic)).width))) + 16);

  container.replaceChildren();
  for (const [index, group] of groups.entries()) {
    const isLast = index === groups.length - 1;
    const heading = createElement('h6', 'mt-3 mb-1', group.title);
    const wrapper = createElement('div', 'c-chart-wrapper');
    wrapper.style.height = `${(group.topics.length * TOPIC_ROW_HEIGHT) + (isLast ? 64 : 36)}px`;
    const canvas = createElement('canvas', 'chart');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${group.title}: ${group.topics.map(topic => topic.label).join(', ')}`);
    wrapper.append(canvas);
    container.append(heading, wrapper);

    const shares = key => group.topics.map(topic => topic.shares[key] * 100);
    const chart = new Chart(canvas, {
      data: {
        labels: group.topics.map(topic => labelOf(topic)),
        datasets: [
          ...series.map(({key, label, color}) => ({
            type: 'line',
            label,
            data: shares(key),
            showLine: false,
            backgroundColor: color,
            borderColor: color,
            pointRadius: 6,
            pointHoverRadius: 7,
            order: 1
          })),
          {
            type: 'bar',
            label: 'range',
            data: group.topics.map(topic => {
              const values = Object.values(topic.shares).map(share => share * 100);
              return [Math.min(...values), Math.max(...values)];
            }),
            backgroundColor: NEUTRAL_COLOR,
            barThickness: 2,
            order: 2
          }
        ]
      },
      options: {
        indexAxis: 'y',
        maintainAspectRatio: false,
        interaction: {mode: 'index', axis: 'y', intersect: false},
        plugins: {
          legend: {display: false},
          tooltip: {
            mode: 'index',
            axis: 'y',
            intersect: false,
            external: detailsTooltip,
            filter: item => item.dataset.type === 'line',
            callbacks: {
              label: item => `${item.dataset.label}: ${item.parsed.x.toFixed(1)}%`
            }
          }
        },
        scales: {
          x: {
            min: 0,
            max: xMax,
            border: {color: borderColor()},
            grid: {color: borderColor()},
            ticks: {color: bodyColor(), stepSize: 1, callback: percentTick},
            title: {display: isLast, text: axisTitle, color: bodyColor()}
          },
          y: {
            grid: {display: false},
            ticks: {color: bodyColor(), autoSkip: false},
            afterFit: scale => {
              scale.width = labelWidth;
            }
          }
        }
      }
    });
    chart.$details = dataPoint => details(group.topics[dataPoint.dataIndex]);
  }
};

const loadTopics = async subreddits => {
  try {
    renderTopics(await fetchJSON('data/topics/topics.json'), subreddits);
  } catch (error) {
    document.getElementById('compare-topics-subtitle').textContent = error.message;
  }
};

// ---------------------------------------------------------------------------
// r/kallmann_syndrome vs. Focus Groups (data/topics/focus_groups.json, built by
// scripts/build_topics.py): the same dot charts, comparing one subreddit with focus-group sentences.
// ---------------------------------------------------------------------------
const FOCUS_KEY = 'focus_groups';

const renderFocusGroups = (data, subreddits) => {
  const community = subreddits.find(subreddit => subreddit.name === data.community)?.display_name ?? data.community;
  const sentences = data.sentences[FOCUS_KEY];
  const count = value => value.toLocaleString('en-US');
  const percent = value => `${Math.round(value * 100)}%`;
  const outliers = Object.values(data.outlier_share);
  const outlierShare = outliers.reduce((sum, share) => sum + share, 0) / outliers.length;
  const ratio = Math.round(data.cutoff / (1 - data.cutoff));
  const unstable = data.groups.some(group => group.topics.some(topic => !topic.robust));

  document.getElementById('compare-focus-subtitle').textContent =
    `One BERTopic model fit on ${count(sentences)} sentences from focus groups with Kallmann syndrome patients and ` +
    `an equal-sized random sample of ${community} sentences. ` +
    `About ${percent(outlierShare)} of sentences fit no topic and aren't shown.`;
  document.getElementById('compare-focus-cutoff').textContent =
    `A topic is grouped with a source when at least ${percent(data.cutoff)} of its sentences come from there ` +
    `(at least ${ratio}× more common). This is a cutoff, not a statistical test.`;
  document.getElementById('compare-focus-unstable').textContent = unstable ?
    `* Fell in the same group in fewer than half of ${data.reruns} reruns with other ${community} samples, so less certain.` : '';

  drawTopicGroups({
    legend: document.getElementById('compare-focus-legend'),
    container: document.getElementById('compare-focus-groups'),
    groups: data.groups,
    series: [
      {key: data.community, label: community, color: compareState.colors.get(data.community) ?? CATEGORY_COLORS[0]},
      {key: FOCUS_KEY, label: 'Focus groups', color: CATEGORY_COLORS[2]}
    ],
    labelOf: topic => (topic.robust ? topic.label : `${topic.label} *`),
    details: topic => [
      `Sentences: ${community} ${count(topic.counts[data.community])}, focus groups ${count(topic.counts[FOCUS_KEY])} (of ${count(sentences)} each)`,
      `Same group in ${topic.runs_same_group} of ${data.reruns} reruns with other samples`,
      `Keywords: ${topic.keywords.join(', ')}`
    ],
    axisTitle: 'Share of each source\'s sentences'
  });
};

const loadFocusGroups = async subreddits => {
  try {
    renderFocusGroups(await fetchJSON('data/topics/focus_groups.json'), subreddits);
  } catch (error) {
    document.getElementById('compare-focus-subtitle').textContent = error.message;
  }
};

const compareRange = createDateRange('compare', updateCompare);

const setupCompare = communities => {
  const enough = communities.length >= 2;
  for (const element of document.querySelectorAll('[data-compare-content]')) {
    element.classList.toggle('d-none', !enough);
  }
  document.getElementById('compare-empty').classList.toggle('d-none', enough);
  if (!enough) {
    compareSubtitle.textContent = communities[0]?.display_name ?? '';
    return;
  }

  compareState.communities = communities;
  compareState.colors = communityColors(communities);
  const types = unique(communities.flatMap(community => community.whatOrder));
  compareTrendSelect.replaceChildren(...types.map(name => new Option(name, name)));
  // Period covered by any community's posts or comments (ISO dates compare as strings)
  const starts = communities.flatMap(community => [community.range.start, community.commentRange.start]).sort();
  const ends = communities.flatMap(community => [community.range.end, community.commentRange.end]).sort();
  compareRange.setBounds({start: starts[0], end: ends.at(-1)});
};

const init = async () => {
  const data = await loadCommunities({comments: true});
  setupCompare(data ? [...data.loaded.values()] : []);
  if (data && data.loaded.size >= 2) {
    loadTopics(data.subreddits);
  }
  if (data) {
    loadFocusGroups(data.subreddits);
  }
};

init();
