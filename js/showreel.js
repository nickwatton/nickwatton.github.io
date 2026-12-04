(() => {

  const escapeHtml = value => String(value).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const slugify = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  function buildItem(item) {
    const flashBadge = item.flash
      ? ' <span class="badge-flash" title="Built with Adobe Flash. Needs an emulator to run.">Flash (.swf)</span>'
      : '';
    const defunctBadge = item.defunct
      ? ' <span class="badge-defunct" title="Can no longer work as originally built.">Defunct</span>'
      : '';
    const title = item.url
      ? `<a href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a>`
      : escapeHtml(item.title);
    const meta = [item.agency, item.dateRange].filter(Boolean).map(escapeHtml).join(' · ');
    const metaHtml = meta ? `<p class="job-date">${meta}</p>` : '';
    const thumb = item.thumb ? `<img loading="lazy" class="thumb" alt="" src="${escapeHtml(item.thumb)}">` : '';
    // Descriptions are either a string or an array of paragraphs
    const description = [].concat(item.description || [])
      .map(p => `<p>${escapeHtml(p)}</p>`)
      .join('\n            ');
    const techStack = item.techStack ? `<p class="tech-stack">${escapeHtml(item.techStack)}</p>` : '';
    const linkList = (links, label) => links && links.length
      ? `<p class="variants">${label ? `<span>${label}</span>` : ''}${links
          .map(l => `<a href="${escapeHtml(l.url)}">${escapeHtml(l.label)}</a>`)
          .join('')}</p>`
      : '';

    return `<div class="job">
          ${thumb}
          <div class="job-body">
            <p class="title">${title}${flashBadge}${defunctBadge}</p>
            ${metaHtml}
            ${description}
            ${techStack}
            ${linkList(item.variants)}
            ${linkList(item.links, 'Original links:')}
          </div>
        </div>`;
  }

  // Items with "exclude": true stay in the data but are not rendered
  function groupByCategory(items) {
    const categories = new Map();
    items.filter(item => !item.exclude).forEach(item => {
      if (!categories.has(item.category)) categories.set(item.category, []);
      categories.get(item.category).push(item);
    });
    return categories;
  }

  function buildNavigation(categories) {
    const links = [...categories.keys()]
      .map(category => `<li><a href="#${slugify(category)}">${escapeHtml(category)}</a></li>`)
      .join('\n            ');

    return `<header>Quick links</header>
        <nav>
          <ul>
            ${links}
          </ul>
        </nav>`;
  }

  function buildListing(categories) {
    return [...categories].map(([category, list]) => `<section id="${slugify(category)}">
        <header>${escapeHtml(category)}</header>
      </section>
      <div class="jobListing">
        ${list.map(buildItem).join('\n        ')}
      </div>`).join('\n      ');
  }

  fetch('/showreel/data/showreel.json')
    .then(res => res.json())
    .then(data => {
      const categories = groupByCategory(data.items);
      document.getElementById('intro').innerHTML = data.intro.map(p => `<p>${p}</p>`).join('');
      document.getElementById('navigation').innerHTML = buildNavigation(categories);
      document.getElementById('listing').innerHTML = buildListing(categories);
    })
    .catch(err => console.error('Failed to load showreel data:', err));

})();
