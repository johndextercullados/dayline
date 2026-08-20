// script.js — application logic for Personal Activity & Deadline Manager
(() => {
  const storageKey = 'pam_tasks_v2';
  const maxImageDimension = 1024;

  // Helpers
  const uid = () => 't' + Date.now() + Math.random().toString(36).slice(2,8);
  const todayISO = () => { const d=new Date(); d.setHours(0,0,0,0); return d.toISOString().slice(0,10); };
  const daysBetween = (a,b) => { const A=new Date(a); const B=new Date(b); A.setHours(0,0,0,0); B.setHours(0,0,0,0); return Math.round((B-A)/(24*60*60*1000)); };
  const pad2 = (n) => String(n).padStart(2,'0');
  const localDateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
  const toLocalDateTime = (d) => `${localDateStr(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

  // State
  let tasks = [];

  // Storage
  function load(){ try{ tasks = JSON.parse(localStorage.getItem(storageKey) || '[]'); }catch(e){ tasks=[]; } }
  function save(){ localStorage.setItem(storageKey, JSON.stringify(tasks)); renderAll(); }

  // Image compression (used only inside modal for user-supplied images)
  function compressImage(file){ return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = ()=>{
        let w = img.width, h = img.height; const max = maxImageDimension;
        if(w>max || h>max){ if(w>h){ h = Math.round(h * max / w); w = max; } else { w = Math.round(w * max / h); h = max; } }
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d'); ctx.drawImage(img,0,0,w,h);
        const dataURL = canvas.toDataURL('image/jpeg', 0.78);
        resolve(dataURL);
      };
      img.onerror = reject; img.src = e.target.result;
    };
    reader.onerror = reject; reader.readAsDataURL(file);
  }); }

  // DOM refs
  const createForm = document.getElementById('createForm');
  const titleInput = document.getElementById('title');
  const deadlineInput = document.getElementById('deadline');
  const priorityGroup = document.getElementById('priorityGroup');
  const clearBtn = document.getElementById('clearBtn');
  const alertsWrap = document.getElementById('alerts');
  const taskList = document.getElementById('taskList');
  const taskCount = document.getElementById('taskCount');
  const calendarEl = document.getElementById('calendar');

  // Modal refs
  const modal = document.getElementById('modal');
  const modalTitle = document.getElementById('modalTitle');
  const modalStatus = document.getElementById('modalStatus');
  const modalCountdown = document.getElementById('modalCountdown');
  const modalNotes = document.getElementById('modalNotes');
  const modalImage = document.getElementById('modalImage');
  const modalImageInput = document.getElementById('modalImageInput');
  const updateTaskBtn = document.getElementById('updateTask');
  const toggleCompleteBtn = document.getElementById('toggleComplete');
  const deleteTaskBtn = document.getElementById('deleteTask');
  const closeModalBtn = document.getElementById('closeModal');

  let activeTaskId = null;

  // Priority segmented control
  function getPriority(){
    const active = priorityGroup.querySelector('.seg-option.is-active') || priorityGroup.querySelector('.seg-option');
    return { value: active.dataset.value, color: active.dataset.color };
  }
  priorityGroup.addEventListener('click', (e) => {
    const label = e.target.closest('.seg-option');
    if(!label) return;
    priorityGroup.querySelectorAll('.seg-option').forEach(l => l.classList.toggle('is-active', l === label));
    const radio = label.querySelector('input[type="radio"]');
    if(radio) radio.checked = true;
  });

  // FullCalendar init
  const calendar = new FullCalendar.Calendar(calendarEl, {
    initialView: 'timeGridWeek',
    headerToolbar: { left: 'prev,next todayBtn', center: 'title', right: 'dayGridMonth,dayGridWeek' },
    customButtons: {
      todayBtn: { text: 'today', click: () => calendar.today() }
    },
    height: 'auto',
    selectable: true,
    editable: true, // enable drag / resize-to-reschedule
    eventStartEditable: true,
    eventDurationEditable: true,
    views: {
      timeGridWeek: {
        type: 'timeGrid',
        duration: { weeks: 1 },
        slotMinTime: '06:00:00',
        slotMaxTime: '24:00:00',
        allDaySlot: true
      }
    },
    slotLabelFormat: {
      hour: 'numeric',
      minute: '2-digit',
      meridiem: 'short'
    },
    eventDidMount: (info) => {
      const ev = info.event.extendedProps || {};
      if (ev && ev.color) info.el.style.backgroundColor = ev.color;
      if (ev && ev.completed) { info.el.classList.add('muted-completed'); }
    },
    eventClick: (info) => {
      const id = info.event.extendedProps?.id;
      if (id) openModal(id);
    },
    eventDrop: (info) => syncDeadlineFromEvent(info.event),
    eventResize: (info) => syncDeadlineFromEvent(info.event)
  });
  calendar.render();

  // Update a task's deadline when its calendar bar is dragged or resized.
  function syncDeadlineFromEvent(event){
    try {
      const id = event.extendedProps?.id;
      if (!id) return;
      const task = tasks.find(t => t.id === id);
      if (!task) return;
      if (event.allDay) {
        // For all-day events end is exclusive (next day), so the deadline is end - 1 day
        const end = event.end || new Date(event.start.getTime() + 86400000);
        task.deadline = toLocalDateTime(new Date(end.getTime() - 86400000));
      } else {
        const nd = event.end || event.start;
        task.deadline = toLocalDateTime(new Date(nd));
      }
      save();
    } catch (e) {
      console.error('Failed to update task deadline', e);
    }
  }

  // Render functions
  function renderList(){
    taskList.innerHTML = '';
    const sorted = tasks.slice().sort((a,b)=> new Date(a.deadline) - new Date(b.deadline));
    taskCount.textContent = tasks.filter(t=>!t.completed).length;
    for(const t of sorted){
      const daysLeft = daysBetween(todayISO(), t.deadline);
      const item = document.createElement('div');
      item.className = 'task-item' + (t.completed ? ' is-completed' : '');
      item.style.setProperty('--bar', t.color || 'var(--priority-medium)');

      const info = document.createElement('div'); info.className = 'task-info';
      const title = document.createElement('div'); title.className = 'task-title'; title.textContent = t.title;
      const meta = document.createElement('div'); meta.className = 'task-meta';
      meta.textContent = (daysLeft<0? `${-daysLeft} days overdue` : `${daysLeft} days remaining`) + ' • ' + t.deadline;
      info.appendChild(title); info.appendChild(meta);

      if(t.notes){
        const notes = document.createElement('div'); notes.className = 'task-notes'; notes.textContent = t.notes;
        info.appendChild(notes);
      }

      const side = document.createElement('div'); side.className = 'task-side';
      const chk = document.createElement('input'); chk.type = 'checkbox'; chk.className = 'task-check'; chk.checked = !!t.completed; chk.title='Toggle Completed';
      chk.addEventListener('change', ()=>{ t.completed = chk.checked; save(); });
      const openBtn = document.createElement('button'); openBtn.textContent = 'Open'; openBtn.className = 'task-open';
      openBtn.addEventListener('click', ()=> openModal(t.id));
      side.appendChild(chk); side.appendChild(openBtn);

      item.appendChild(info); item.appendChild(side);
      taskList.appendChild(item);
    }
  }

  function renderAlerts(){
    alertsWrap.innerHTML = '';
    const upcoming = tasks.filter(t=>!t.completed).filter(t=> daysBetween(todayISO(), t.deadline) <= 2);
    if(!upcoming.length) return;
    const wrap = document.createElement('div'); wrap.className = 'alert';
    const head = document.createElement('div'); head.className = 'alert-title'; head.textContent = 'Upcoming deadlines'; wrap.appendChild(head);
    const list = document.createElement('div'); list.className = 'alert-list';
    upcoming.forEach(t=>{
      const d = daysBetween(todayISO(), t.deadline);
      const txt = d<0? `${t.title} — ${-d} days overdue` : `${t.title} — ${d} days left`;
      const el = document.createElement('div'); el.textContent = txt; list.appendChild(el);
    });
    wrap.appendChild(list); alertsWrap.appendChild(wrap);
  }

  function buildEvents(){
    const evts = [];
    const todayStr = todayISO();
    const todayDate = new Date(todayStr + 'T00:00:00');
    for(const t of tasks){
      // Single all-day bar from today to the deadline — a visual of days remaining.
      try {
        const dl = new Date(t.deadline);
        if (isNaN(dl.getTime())) continue;
        let start, end;
        if (dl.getTime() < todayDate.getTime()) {
          // Overdue — show the span from the deadline up to today.
          const dlDate = new Date(dl); dlDate.setHours(0,0,0,0);
          start = localDateStr(dlDate);
          end = todayStr;
        } else {
          // All-day events use an exclusive end, so add one day to include the deadline.
          const endDate = new Date(dl); endDate.setDate(endDate.getDate() + 1); endDate.setHours(0,0,0,0);
          start = todayStr;
          end = localDateStr(endDate);
        }
        evts.push({
          title: t.title,
          start,
          end,
          allDay: true,
          extendedProps: { id: t.id, color: t.color, completed: t.completed }
        });
      } catch(e) { continue; }
    }
    return evts;
  }

  function renderCalendar(){ calendar.removeAllEvents(); const evts = buildEvents(); evts.forEach(e => calendar.addEvent(e)); }

  function renderAll(){ renderList(); renderAlerts(); renderCalendar(); }

  // Modal operations
  function openModal(id){
    const t = tasks.find(x=>x.id===id); if(!t) return;
    activeTaskId = id;
    modalTitle.textContent = t.title;
    modalStatus.textContent = t.completed? 'Completed' : 'Pending';
    modalStatus.className = 'badge ' + (t.completed? 'badge-completed' : 'badge-pending');
    const diff = daysBetween(todayISO(), t.deadline);
    modalCountdown.textContent = (diff<0? `${-diff} days overdue` : `${diff} days remaining`) + ' • ' + t.deadline;
    modalNotes.value = t.notes || '';
    if(t.imageData){ modalImage.src = t.imageData; modalImage.style.display='block'; } else { modalImage.src=''; modalImage.style.display='none'; }
    toggleCompleteBtn.textContent = t.completed? 'Mark as Pending' : 'Mark as Completed';
    toggleCompleteBtn.className = t.completed? 'btn btn-ghost' : 'btn btn-complete';
    modal.classList.remove('hidden'); modal.setAttribute('aria-hidden','false');
  }

  function closeModal(){ modal.classList.add('hidden'); modal.setAttribute('aria-hidden','true'); activeTaskId = null; modalNotes.value=''; modalImage.src=''; modalImage.style.display='none'; modalImageInput.value=''; }

  // Handlers
  createForm.addEventListener('submit', (e)=>{
    e.preventDefault();
    const title = titleInput.value.trim(); const deadline = deadlineInput.value;
    if(!title || !deadline) return;
    const p = getPriority();
    const obj = { id: uid(), title, deadline, priority: p.value, color: p.color, completed:false, createdAt: new Date().toISOString() };
    tasks.push(obj); save(); createForm.reset();
  });

  clearBtn.addEventListener('click', ()=> createForm.reset());

  closeModalBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e)=>{ if(e.target===modal) closeModal(); });

  updateTaskBtn.addEventListener('click', async ()=>{
    if(!activeTaskId) return; const t = tasks.find(x=>x.id===activeTaskId); if(!t) return;
    t.notes = modalNotes.value.trim();
    if(modalImageInput.files && modalImageInput.files[0]){
      try{ t.imageData = await compressImage(modalImageInput.files[0]); }catch(err){ console.error(err); }
    }
    save(); openModal(activeTaskId);
  });

  toggleCompleteBtn.addEventListener('click', ()=>{
    if(!activeTaskId) return; const t = tasks.find(x=>x.id===activeTaskId); if(!t) return; t.completed = !t.completed; save(); openModal(activeTaskId);
  });

  deleteTaskBtn.addEventListener('click', ()=>{
    if(!activeTaskId) return; if(!confirm('Delete this task?')) return; tasks = tasks.filter(x=>x.id!==activeTaskId); save(); closeModal();
  });

  // Initial load
  load(); renderAll();

  // expose for debugging
  window.pam = { load, save, tasks };
})();