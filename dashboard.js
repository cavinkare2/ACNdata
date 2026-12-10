

// ==========================================================
// DATA CONFIGURATION
// ==========================================================

const $ = id => document.getElementById(id);

const SOURCE = window.DASHBOARD_DATA;

const ROWS = SOURCE.rows;

const CATEGORIES = SOURCE.categories;

const BLUE = '#2563eb';

const fmt = n => Number(n || 0).toLocaleString('en-IN');

const pct = (n,t) => t
    ? (100*n/t).toFixed(1)+'%'
    : '0%';

const esc = v => String(v ?? '').replace(
    /[&<>"']/g,
    c => ({
        '&':'&amp;',
        '<':'&lt;',
        '>':'&gt;',
        '"':'&quot;',
        "'":'&#39;'
    })[c]
);

function icons(){

    if(window.lucide) lucide.createIcons();

}

const LABELS = {

    state:'State',

    city:'City',

    shop:'Shop Type',

    category:'Product',

    sales:'Sales Range',

    area:'Store Size',

    format:'Store Format',

    year:'Survey Year',

    locality:'Locality',

    pin:'PIN Code'

};

const ICONS = {

    state:'map',

    city:'building-2',

    shop:'store',

    category:'package',

    sales:'indian-rupee',

    area:'maximize',

    format:'layout-grid',

    year:'calendar',

    locality:'navigation',

    pin:'map-pin'

};

const PRIMARY = [
    'state','city','shop','category','sales'
];

const MORE = [
    'area','format','year','locality','pin'
];

let applied = {};

let draft = {};

let appliedSearch = '';

let currentFilter = 'state';

let moreMode = false;

let selectedRows = [];

let uniqueTotal = 0;

let categoryStats = [];

let mapPoints = [];

let mapMode = 'cluster';

let chartInstance = null;

// ==========================================================
// CASE INSENSITIVE NORMALIZATION
// ==========================================================

function normalize(v){

    return String(v ?? 'NOT SPECIFIED')
        .trim()
        .replace(/\s+/g,' ')
        .toUpperCase() || 'NOT SPECIFIED';

}

function displayName(v){

    const s = String(v ?? '');

    if(s === 'NOT SPECIFIED') return 'Not specified';

    return s.toLowerCase().replace(
        /(^|\s|\/|-)\S/g,
        c=>c.toUpperCase()
    );

}

function shortName(name){

    const names = {

        'Skin Cream E.G. Fair & Lovely':
            'Skin Cream',

        'Hair Colouring products - Creme':
            'Hair Colouring',

        'Talcum Powder/Prickly Heat Powder':
            'Talcum Powder',

        'Toilet Soaps (Bath Soaps)':
            'Toilet Soaps',

        'Shower Gel/Liquid Body Wash':
            'Body Wash',

        'Perfume/Cologne/Deodorant':
            'Perfume / Deo',

        'Shaving Cream/Gel/Foam/Rounds':
            'Shaving Cream',

        'Adult Diapers (e.g. Friends, Kare, Etc.)':
            'Adult Diapers',

        'Electric grooming products (Straightener, dryer, trimmer, etc.)':
            'Electric Grooming',

        'Twin Blades/ Shaving Systems (e.g. Gillette Presto)':
            'Shaving Systems',

        'Hair Removers-Cream/Lotion/Wax':
            'Hair Removers',

        'Sanitary protection (Stayfree)':
            'Sanitary Protection',

        'Dove Shampoo Bottle / Tresemme Shampoo Bottle':
            'Dove / Tresemme',

        'Olay Skin Cream – Pumps, Bottles':
            'Olay Skin Cream'

    };

    return names[name] || displayName(name);

}

// Normalize categorical values again in JavaScript

ROWS.forEach(r=>{

    Object.keys(LABELS).forEach(k=>{

        if(k !== 'category'){

            r[k] = normalize(r[k]);

        }

    });

    if([
        'CHEMISTS',
        'CHEMIST SHOP'
    ].includes(r.shop)){

        r.shop='CHEMIST';

    }

    if([
        'COSMETICS STORE',
        'COSMETIC STORES',
        'COSMETICS STORES'
    ].includes(r.shop)){

        r.shop='COSMETIC STORE';

    }

});

// ==========================================================
// FILTER ENGINE
// ==========================================================

function filterRows(
    filters=applied,
    search=appliedSearch,
    exclude=null
){

    const entries = Object.entries(filters)
        .filter(([k,v])=>k!==exclude && v.length)
        .map(([k,v])=>[k,new Set(v)]);

    const query = search.trim().toLowerCase();

    return ROWS.filter(r=>{

        for(const [key,values] of entries){

            if(key==='category'){

                for(const index of values){

                    if(r.products[Number(index)]!==1){

                        return false;

                    }

                }

            }else if(!values.has(r[key])){

                return false;

            }

        }

        if(query){

            const text = [
                r.id,r.name,r.locality,
                r.city,r.state,r.pin
            ].join(' ').toLowerCase();

            if(!text.includes(query)){

                return false;

            }

        }

        return true;

    });

}

// ==========================================================
// UNIQUE OUTLET COUNTS
// ==========================================================

function uniqueCount(rows){

    return new Set(
        rows.map(r=>r.id)
    ).size;

}

function group(rows,key){

    const groups = new Map();

    rows.forEach(r=>{

        const name = normalize(r[key]);

        if(!groups.has(name)){

            groups.set(name,new Set());

        }

        groups.get(name).add(r.id);

    });

    return [...groups.entries()]

        .map(([name,ids])=>({

            name,

            value:ids.size

        }))

        .sort((a,b)=>

            b.value-a.value ||

            a.name.localeCompare(b.name)

        );

}

// ==========================================================
// PRODUCT AVAILABILITY
// ==========================================================

function calculateCategories(rows){

    return CATEGORIES.map((name,index)=>{

        const yes = new Set();

        const no = new Set();

        rows.forEach(r=>{

            if(r.products[index]===1){

                yes.add(r.id);

            }

            if(r.products[index]===0){

                no.add(r.id);

            }

        });

        // If an outlet has both YES and NO records,
        // prioritize recorded availability.

        yes.forEach(id=>no.delete(id));

        return {

            name,

            value:yes.size,

            no:no.size,

            unknown:Math.max(
                0,
                uniqueTotal-yes.size-no.size
            )

        };

    }).sort((a,b)=>b.value-a.value);

}

// ==========================================================
// FILTER BAR
// ==========================================================

function renderFilterBar(){

    $('filters').innerHTML = PRIMARY.map(k=>{

        const values=applied[k]||[];

        let label='All';

        if(values.length===1){

            label=k==='category'

                ? shortName(CATEGORIES[Number(values[0])])

                : displayName(values[0]);

        }else if(values.length){

            label=values.length+' selected';

        }

        return `

            <button class="filter ${values.length?'active':''}"
            onclick="openFilter('${k}')">

                <b>

                    <i data-lucide="${ICONS[k]}"></i>

                    ${LABELS[k]}

                </b>

                <span>${esc(label)} ▾</span>

            </button>

        `;

    }).join('');

    icons();

}

// ==========================================================
// FILTER DRAWER
// ==========================================================

function openFilter(key,more=false){

    draft=JSON.parse(JSON.stringify(applied));

    currentFilter=key;

    moreMode=more;

    $('outletSearch').value=appliedSearch;

    $('optionSearch').value='';

    $('drawer').classList.add('open');

    $('overlay').style.display='block';

    renderTabs();

    renderOptions();

}

function closeDrawer(){

    $('drawer').classList.remove('open');

    $('overlay').style.display='none';

}

function renderTabs(){

    const scope=moreMode?MORE:PRIMARY;

    $('filterTabs').innerHTML=scope.map(k=>`

        <button class="filtertab ${k===currentFilter?'active':''}"
        onclick="switchFilter('${k}')">

            <i data-lucide="${ICONS[k]}"></i>

            ${LABELS[k]}

            <small>${(draft[k]||[]).length||'All'}</small>

        </button>

    `).join('');

    icons();

}

function switchFilter(key){

    currentFilter=key;

    $('optionSearch').value='';

    renderTabs();

    renderOptions();

}

function renderOptions(){

    const key=currentFilter;

    const query=$('optionSearch').value.toLowerCase();

    const rows=filterRows(

        draft,

        $('outletSearch').value,

        key

    );

    let options=[];

    if(key==='category'){

        options=CATEGORIES.map((name,index)=>({

            key:String(index),

            name:shortName(name),

            value:uniqueCount(
                rows.filter(r=>r.products[index]===1)
            )

        }));

    }else{

        options=group(rows,key).map(r=>({

            key:r.name,

            name:displayName(r.name),

            value:r.value

        }));

    }

    const chosen=draft[key]||[];

    chosen.forEach(value=>{

        if(!options.some(o=>o.key===value)){

            options.push({

                key:value,

                name:key==='category'

                    ? shortName(CATEGORIES[Number(value)])

                    : displayName(value),

                value:0

            });

        }

    });

    options=options.filter(o=>

        o.name.toLowerCase().includes(query)

    );

    options.sort((a,b)=>b.value-a.value);

    const root=$('options');

    root.replaceChildren();

    options.forEach(o=>{

        const button=document.createElement('button');

        button.className='option';

        if(chosen.includes(o.key)){

            button.classList.add('active');

        }

        const name=document.createElement('span');

        name.textContent=o.name;

        const count=document.createElement('small');

        count.textContent=fmt(o.value)+' outlets';

        button.append(name,count);

        button.onclick=()=>{

            draft[key]=draft[key]||[];

            if(draft[key].includes(o.key)){

                draft[key]=draft[key].filter(v=>v!==o.key);

            }else{

                draft[key].push(o.key);

            }

            button.classList.toggle(
                'active',
                draft[key].includes(o.key)
            );

            renderTabs();

        };

        root.appendChild(button);

    });

    if(!options.length){

        root.textContent='No matching values';

    }

}

$('optionSearch').addEventListener(
    'input',
    renderOptions
);

$('outletSearch').addEventListener(
    'input',
    renderOptions
);

function clearCurrent(){

    draft[currentFilter]=[];

    renderTabs();

    renderOptions();

}

function clearAllDraft(){

    draft={};

    $('outletSearch').value='';

    renderTabs();

    renderOptions();

}

function applyFilters(){

    applied=JSON.parse(JSON.stringify(draft));

    appliedSearch=$('outletSearch').value.trim();

    closeDrawer();

    renderFilterBar();

    refresh();

}

function resetFilters(){

    applied={};

    draft={};

    appliedSearch='';

    closeDrawer();

    renderFilterBar();

    refresh();

}

// ==========================================================
// MAP CONFIGURATION
// ==========================================================

const map=L.map('map',{
    preferCanvas:true
}).setView([22.5,79],5);

const osm=L.tileLayer(

    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',

    {
        maxZoom:19,
        attribution:'© OpenStreetMap contributors'
    }

).addTo(map);

const terrain=L.tileLayer(

    'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',

    {
        maxZoom:17,
        attribution:'OpenTopoMap · OpenStreetMap'
    }

);

L.control.layers({

    'OpenStreetMap':osm,

    'Terrain':terrain

}).addTo(map);

let clusters=null;

let heatLayer=null;

function validGPS(r){

    return r.lat!==null

        && r.lon!==null

        && Number.isFinite(Number(r.lat))

        && Number.isFinite(Number(r.lon))

        && r.lat>=6 && r.lat<=38

        && r.lon>=68 && r.lon<=98;

}

function getMapPoints(rows){

    const outlets=new Map();

    rows.forEach(r=>{

        if(validGPS(r) && !outlets.has(r.id)){

            outlets.set(r.id,r);

        }

    });

    return [...outlets.values()];

}

function renderMap(fit=true){

    if(clusters){

        map.removeLayer(clusters);

        clusters=null;

    }

    if(heatLayer){

        map.removeLayer(heatLayer);

        heatLayer=null;

    }

    if(mapMode==='heat' && L.heatLayer){

        heatLayer=L.heatLayer(

            mapPoints.map(r=>[r.lat,r.lon,1]),

            {

                radius:24,

                blur:18,

                maxZoom:12,

                gradient:{

                    0.2:'#bfdbfe',

                    0.5:'#60a5fa',

                    0.8:'#2563eb',

                    1:'#173e79'

                }

            }

        ).addTo(map);

    }else{

        clusters=L.markerClusterGroup({

            maxClusterRadius:45,

            removeOutsideVisibleBounds:true,

            showCoverageOnHover:false

        });

        const markers=mapPoints.map(r=>{

            const color=r.shop.includes('COSMETIC')

                ? '#7c3aed'

                : r.shop.includes('CHEMIST')

                    ? '#2563eb'

                    : '#94a3b8';

            const marker=L.marker([r.lat,r.lon],{

                icon:L.divIcon({

                    className:'',

                    html:`<div style="
                        width:12px;
                        height:12px;
                        border-radius:50%;
                        background:${color};
                        border:2px solid white;
                        box-shadow:0 1px 4px #0003;
                    "></div>`,

                    iconSize:[12,12],

                    iconAnchor:[6,6]

                })

            });

            marker.bindPopup(()=>`

                <strong style="color:#1d4ed8;font-size:14px">

                    ${esc(r.name)}

                </strong>

                <hr>

                ${[

                    ['Outlet Code',r.id],

                    ['Shop Type',displayName(r.shop)],

                    ['City',displayName(r.city)],

                    ['State',displayName(r.state)],

                    ['Locality',displayName(r.locality)],

                    ['Store Size',r.area],

                    ['Daily Sales Range',r.sales]

                ].map(([k,v])=>`

                    <div style="margin:5px 0;font-size:11px">

                        <b>${k}:</b> ${esc(v)}

                    </div>

                `).join('')}

            `);

            return marker;

        });

        clusters.addLayers(markers);

        map.addLayer(clusters);

    }

    if(fit && mapPoints.length){

        map.fitBounds(

            mapPoints.map(r=>[r.lat,r.lon]),

            {

                padding:[25,25],

                maxZoom:13

            }

        );

    }else if(fit){

        map.setView([22.5,79],5);

    }

    $('mapnote').textContent=

        fmt(mapPoints.length)+' mapped outlets';

}

function setMapMode(mode){

    mapMode=mode;

    $('clusterBtn').classList.toggle(
        'active',mode==='cluster'
    );

    $('heatBtn').classList.toggle(
        'active',mode==='heat'
    );

    renderMap(false);

}

function expandMap(){

    $('mapCard').classList.toggle('maplarge');

    setTimeout(()=>map.invalidateSize(),100);

}

// ==========================================================
// KPI CARDS
// ==========================================================

function renderKPI(){

    const chemists=uniqueCount(

        selectedRows.filter(r=>r.shop==='CHEMIST')

    );

    const cosmetics=uniqueCount(

        selectedRows.filter(r=>r.shop.includes('COSMETIC'))

    );

    const states=group(selectedRows,'state')
        .filter(r=>r.name!=='NOT SPECIFIED').length;

    const cities=new Set(

        selectedRows

            .filter(r=>r.city!=='NOT SPECIFIED')

            .map(r=>JSON.stringify([r.state,r.city]))

    ).size;

    const metrics=[

        [
            'Total Outlets',
            fmt(uniqueTotal),
            'store',
            'Unique TDLinx codes'
        ],

        [
            'Chemists',
            fmt(chemists),
            'pill',
            pct(chemists,uniqueTotal)+' of outlets'
        ],

        [
            'Cosmetic Stores',
            fmt(cosmetics),
            'shopping-bag',
            pct(cosmetics,uniqueTotal)+' of outlets'
        ],

        [
            'States Covered',
            fmt(states),
            'map',
            'Geographic footprint'
        ],

        [
            'Cities Covered',
            fmt(cities),
            'building-2',
            'Surveyed markets'
        ],

        [
            'Mapped Coverage',
            pct(mapPoints.length,uniqueTotal),
            'map-pin',
            fmt(mapPoints.length)+' geocoded outlets'
        ]

    ];

    $('kpis').innerHTML=metrics.map(

        ([name,value,icon,note])=>`

            <div class="metric">

                <div class="metric-top">

                    <span>${name}</span>

                    <span class="metric-icon">

                        <i data-lucide="${icon}"></i>

                    </span>

                </div>

                <div class="metric-value">${value}</div>

                <div class="metric-note">${note}</div>

            </div>

        `

    ).join('');

    icons();

}

// ==========================================================
// ALL RECORDS - SCROLLABLE RANKINGS
// ==========================================================

function renderList(id,data,total,category=false){

    // No Top 5 or Top 10 limit.

    const max=Math.max(
        1,
        ...data.map(r=>r.value)
    );

    $(id).innerHTML=data.map((r,i)=>`

        <div class="rankrow">

            <div class="ranknumber ${i===0?'first':''}">

                ${String(i+1).padStart(2,'0')}

            </div>

            <div class="rankbody">

                <div class="rankline">

                    <span class="rankname"
                    title="${esc(r.name)}">

                        ${esc(
                            category
                            ? shortName(r.name)
                            : displayName(r.name)
                        )}

                    </span>

                    <span class="rankvalue">

                        ${fmt(r.value)}

                    </span>

                    <span class="rankshare">

                        ${pct(r.value,total)}

                    </span>

                </div>

                <div class="track">

                    <i style="width:${100*r.value/max}%"></i>

                </div>

            </div>

        </div>

    `).join('') || 'No matching outlets';

    $(id).scrollTop=0;

}

// ==========================================================
// OUTLET COMPOSITION
// ==========================================================

function renderDonut(){

    // Assign each outlet to one composition group.
    // Conflicting shop types are shown separately.

    const types=new Map();

    selectedRows.forEach(r=>{

        if(!types.has(r.id)){

            types.set(r.id,new Set());

        }

        types.get(r.id).add(normalize(r.shop));

    });

    const counts=new Map();

    types.forEach(values=>{

        const known=[...values].filter(
            v=>v!=='NOT SPECIFIED'
        );

        const type=known.length>1

            ? 'MULTIPLE SHOP TYPES'

            : known[0]||'NOT SPECIFIED';

        counts.set(
            type,
            (counts.get(type)||0)+1
        );

    });

    const data=[...counts.entries()].map(([name,value])=>({

        name:displayName(name),

        value,

        itemStyle:{

            color:name==='CHEMIST'

                ? '#2563eb'

                : name.includes('COSMETIC')

                    ? '#7c3aed'

                    : '#94a3b8'

        }

    }));

    if(!chartInstance){

        chartInstance=echarts.init($('shopChart'));

    }

    chartInstance.setOption({

        tooltip:{

            trigger:'item',

            formatter:p=>

                esc(p.name)+'<br>'+

                fmt(p.value)+' outlets<br>'+

                pct(p.value,uniqueTotal)

        },

        title:{

            text:fmt(uniqueTotal),

            subtext:'Outlets',

            left:'center',

            top:'32%',

            textStyle:{

                fontSize:19,

                color:'#1d4ed8'

            },

            subtextStyle:{fontSize:10}

        },

        legend:{

            type:'scroll',

            bottom:0,

            itemWidth:8,

            itemHeight:8,

            textStyle:{fontSize:9}

        },

        series:[{

            type:'pie',

            radius:['48%','72%'],

            center:['50%','43%'],

            data:data,

            itemStyle:{

                borderColor:'white',

                borderWidth:3,

                borderRadius:5

            },

            label:{

                show:true,

                position:'inside',

                fontSize:10,

                formatter:p=>pct(p.value,uniqueTotal)

            },

            labelLayout:{

                hideOverlap:true

            }

        }]

    },true);

}

// ==========================================================
// DETAILS POPUP
// ==========================================================

function modal(title,content){

    const root=document.createElement('div');

    root.className='modal';

    root.innerHTML=`

        <div class="modalbox">

            <div class="modalhead">

                <h2>${esc(title)}</h2>

                <button class="btn closeModal">Close</button>

            </div>

            <div class="modalbody">

                ${content}

            </div>

        </div>

    `;

    document.body.appendChild(root);

    root.querySelector('.closeModal').onclick=

        ()=>root.remove();

    root.onclick=e=>{

        if(e.target===root) root.remove();

    };

}

function showCategories(){

    modal(

        'Complete Product Category Analysis',

        `

        <table>

            <thead>

                <tr>

                    <th>Product Category</th>

                    <th>Available</th>

                    <th>Penetration</th>

                    <th>Unavailable</th>

                    <th>Unavailable %</th>

                    <th>Unknown</th>

                </tr>

            </thead>

            <tbody>

                ${categoryStats.map(r=>`

                    <tr>

                        <td>${esc(r.name)}</td>

                        <td>${fmt(r.value)}</td>

                        <td>${pct(r.value,uniqueTotal)}</td>

                        <td>${fmt(r.no)}</td>

                        <td>${pct(r.no,uniqueTotal)}</td>

                        <td>${fmt(r.unknown)}</td>

                    </tr>

                `).join('')}

            </tbody>

        </table>

        <p>Missing responses are excluded from unavailable counts.
        If an outlet has conflicting YES and NO records,
        recorded availability takes priority.</p>

        `

    );

}

function showOutlets(){

    modal(

        'Outlet Directory · '+fmt(selectedRows.length)+' records',

        `

        <table>

            <thead>

                <tr>

                    <th>TDLinx</th>

                    <th>Outlet</th>

                    <th>State</th>

                    <th>City</th>

                    <th>Shop Type</th>

                    <th>Store Size</th>

                    <th>Daily Sales Range</th>

                </tr>

            </thead>

            <tbody>

                ${selectedRows.map(r=>`

                    <tr>

                        ${[

                            r.id,

                            r.name,

                            displayName(r.state),

                            displayName(r.city),

                            displayName(r.shop),

                            r.area,

                            r.sales

                        ].map(v=>`

                            <td>${esc(v)}</td>

                        `).join('')}

                    </tr>

                `).join('')}

            </tbody>

        </table>

        `

    );

}

// ==========================================================
// EXPORT FILTERED CSV
// ==========================================================

function csvCell(v){

    let text=String(v??'');

    // Prevent spreadsheet formula execution.

    if(/^[\s]*[=+\-@]/.test(text)){

        text="'"+text;

    }

    return '"'+text.replaceAll('"','""')+'"';

}

function downloadData(){

    const headers=[

        'TDLinx',

        'Name of Outlet',

        'State Name',

        'City Name',

        'Shop Type',

        'Store Format',

        'Business Area (In SQ FT)',

        'Daily Sales Range',

        'Locality',

        'PIN',

        'Year',

        'Latitude',

        'Longitude',

        ...CATEGORIES

    ];

    const lines=[headers.map(csvCell).join(',')];

    selectedRows.forEach(r=>{

        const values=[

            r.id,

            r.name,

            r.state,

            r.city,

            r.shop,

            r.format,

            r.area,

            r.sales,

            r.locality,

            r.pin,

            r.year,

            r.lat,

            r.lon,

            ...r.products.map(v=>

                v===1?'YES':v===0?'NO':''

            )

        ];

        lines.push(values.map(csvCell).join(','));

    });

    const blob=new Blob(

        ['\uFEFF'+lines.join('\r\n')],

        {type:'text/csv;charset=utf-8;'}

    );

    const url=URL.createObjectURL(blob);

    const link=document.createElement('a');

    link.href=url;

    link.download='Filtered_Chemist_Cosmetics.csv';

    link.click();

    setTimeout(()=>URL.revokeObjectURL(url),1000);

}

// ==========================================================
// REFRESH ALL DASHBOARD COMPONENTS
// ==========================================================

function refresh(){

    const start=performance.now();

    selectedRows=filterRows();

    uniqueTotal=uniqueCount(selectedRows);

    mapPoints=getMapPoints(selectedRows);

    categoryStats=calculateCategories(selectedRows);

    renderKPI();

    const states=group(selectedRows,'state');

    // Keep cities with the same name in different
    // states as separate markets.

    const cityRows=selectedRows.map(r=>({

        ...r,

        cityMarket:r.city+' | '+r.state

    }));

    const cities=group(cityRows,'cityMarket');

    const areas=group(selectedRows,'area');

    const sales=group(selectedRows,'sales');

    renderList('stateList',states,uniqueTotal);

    renderList('cityList',cities,uniqueTotal);

    renderList('areaList',areas,uniqueTotal);

    renderList('salesList',sales,uniqueTotal);

    renderList(

        'categoryList',

        categoryStats,

        uniqueTotal,

        true

    );

    const gaps=categoryStats.map(r=>({

        name:r.name,

        value:r.no

    })).sort((a,b)=>b.value-a.value);

    renderList(

        'gapList',

        gaps,

        uniqueTotal,

        true

    );

    $('stateCount').textContent=states.length+' groups';

    $('cityCount').textContent=cities.length+' groups';

    renderDonut();

    renderMap();

    const active=Object.values(applied)

        .reduce((sum,v)=>sum+v.length,0);

    $('status').textContent=

        fmt(uniqueTotal)+' unique outlets · '+

        fmt(selectedRows.length)+' survey records · '+

        active+' selected filter values'+

        (appliedSearch?' · Search: '+appliedSearch:'')+

        ' · '+

        ((performance.now()-start)/1000).toFixed(2)+'s';

    setTimeout(()=>{

        map.invalidateSize();

        chartInstance?.resize();

    },100);

}

// ==========================================================
// INITIALIZATION
// ==========================================================

window.addEventListener('resize',()=>{

    map.invalidateSize();

    chartInstance?.resize();

});

document.addEventListener('keydown',e=>{

    if(e.key==='Escape'){

        closeDrawer();

        $('mapCard').classList.remove('maplarge');

        document.querySelectorAll('.modal')

            .forEach(m=>m.remove());

        setTimeout(()=>map.invalidateSize(),100);

    }

});

renderFilterBar();

icons();

refresh();

