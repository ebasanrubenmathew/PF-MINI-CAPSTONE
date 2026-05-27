const TaskManager = (function () {
  let tasks = [];
  let currentFilter = 'All';
  let searchQuery = '';
  let debounceTimer = null;
  let nextId = 1;

  const elements = {
    form: document.getElementById('taskForm'),
    taskInput: document.getElementById('taskInput'),
    categorySelect: document.getElementById('categorySelect'),
    prioritySelect: document.getElementById('prioritySelect'),
    taskList: document.getElementById('taskList'),
    searchInput: document.getElementById('searchInput'),
    filterArea: document.getElementById('filterArea'),
    totalCount: document.getElementById('totalCount'),
    completedCount: document.getElementById('completedCount'),
    pendingCount: document.getElementById('pendingCount'),
    darkModeToggle: document.getElementById('darkModeToggle'),
    notificationContainer: document.getElementById('notificationContainer'),
    loadingOverlay: document.getElementById('loadingOverlay'),
    exportBtn: document.getElementById('exportBtn'),
  };

  function init() {
    loadFromStorage().then(function () {
      render();
    });
    fetchCategories();
    bindEvents();
  }

  function bindEvents() {
    elements.form.addEventListener('submit', handleAddTask);
    elements.taskList.addEventListener('click', handleTaskClick);
    elements.taskList.addEventListener('dblclick', handleTaskDblClick);
    elements.searchInput.addEventListener('input', handleSearchInput);
    elements.filterArea.addEventListener('click', handleFilterClick);
    elements.darkModeToggle.addEventListener('click', toggleDarkMode);
    elements.exportBtn.addEventListener('click', exportTasks);
    document.addEventListener('keydown', handleInlineEditKeydown);
  }

  function handleAddTask(event) {
    event.preventDefault();
    const title = elements.taskInput.value.trim();
    if (!title) return;
    const category = elements.categorySelect.value;
    const priority = elements.prioritySelect.value;
    const task = {
      id: nextId++,
      title,
      completed: false,
      category,
      priority,
      timerSeconds: 0,
      timerRunning: false,
      timerInterval: null,
    };
    tasks.push(task);
    elements.taskInput.value = '';
    saveToStorage();
    render();
    showNotification('Task added successfully!', 'success');
  }

  function handleTaskClick(event) {
    const target = event.target;
    const taskItem = target.closest('.task-item');
    if (!taskItem) return;
    const id = Number(taskItem.dataset.id);
    if (target.classList.contains('task-check')) {
      toggleComplete(id);
    } else if (target.classList.contains('delete-btn')) {
      deleteTask(id);
    } else if (target.classList.contains('timer-start')) {
      timerStart(id);
    } else if (target.classList.contains('timer-pause')) {
      timerPause(id);
    } else if (target.classList.contains('timer-reset')) {
      timerReset(id);
    } else if (target.classList.contains('timer-set-btn')) {
      timerSet(id, target);
    }
  }

  function handleTaskDblClick(event) {
    const target = event.target;
    if (!target.classList.contains('task-text')) return;
    if (target.classList.contains('completed')) return;
    startInlineEdit(target);
  }

  function startInlineEdit(element) {
    const taskItem = element.closest('.task-item');
    const id = Number(taskItem.dataset.id);
    const task = getTaskById(id);
    if (!task || task.completed) return;
    element.contentEditable = true;
    element.classList.add('editing');
    element.focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function handleInlineEditKeydown(event) {
    if (event.key === 'Enter') {
      const active = document.activeElement;
      if (active && active.classList.contains('editing')) {
        event.preventDefault();
        finishInlineEdit(active);
      }
    }
    if (event.key === 'Escape') {
      const active = document.activeElement;
      if (active && active.classList.contains('editing')) {
        cancelInlineEdit(active);
      }
    }
  }

  function finishInlineEdit(element) {
    const taskItem = element.closest('.task-item');
    if (!taskItem) return;
    const id = Number(taskItem.dataset.id);
    const task = getTaskById(id);
    if (!task) return;
    const newTitle = element.textContent.trim();
    if (newTitle) {
      task.title = newTitle;
      saveToStorage();
      render();
      showNotification('Task updated!', 'success');
    } else {
      element.textContent = task.title;
      element.contentEditable = false;
      element.classList.remove('editing');
    }
  }

  function cancelInlineEdit(element) {
    const taskItem = element.closest('.task-item');
    if (!taskItem) return;
    const id = Number(taskItem.dataset.id);
    const task = getTaskById(id);
    if (task) {
      element.textContent = task.title;
    }
    element.contentEditable = false;
    element.classList.remove('editing');
  }

  function toggleComplete(id) {
    const task = getTaskById(id);
    if (!task) return;
    task.completed = !task.completed;
    if (task.completed && task.timerRunning) {
      timerPause(id);
    }
    saveToStorage();
    render();
    showNotification(
      task.completed ? 'Task completed!' : 'Task reopened!',
      'success'
    );
  }

  function deleteTask(id) {
    const task = getTaskById(id);
    if (task && task.timerInterval) {
      clearInterval(task.timerInterval);
    }
    tasks = tasks.filter(function (t) {
      return t.id !== id;
    });
    saveToStorage();
    render();
    showNotification('Task deleted!', 'success');
  }

  function handleSearchInput() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      searchQuery = elements.searchInput.value.trim().toLowerCase();
      render();
    }, 300);
  }

  function handleFilterClick(event) {
    const btn = event.target.closest('.filter-btn');
    if (!btn) return;
    document.querySelectorAll('.filter-btn').forEach(function (b) {
      b.classList.remove('active');
    });
    btn.classList.add('active');
    currentFilter = btn.dataset.category;
    render();
  }

  function getFilteredTasks() {
    return tasks.filter(function (task) {
      const matchesCategory =
        currentFilter === 'All' || task.category === currentFilter;
      const matchesSearch =
        !searchQuery ||
        task.title.toLowerCase().includes(searchQuery);
      return matchesCategory && matchesSearch;
    });
  }

  function render() {
    const filtered = getFilteredTasks();
    const total = tasks.length;
    const completed = tasks.filter(function (t) {
      return t.completed;
    }).length;
    const pending = total - completed;

    elements.totalCount.textContent = 'Total: ' + total;
    elements.completedCount.textContent = 'Completed: ' + completed;
    elements.pendingCount.textContent = 'Pending: ' + pending;

    if (filtered.length === 0) {
      elements.taskList.innerHTML =
        '<li class="empty-state">No tasks found.</li>';
      return;
    }

    elements.taskList.innerHTML = filtered
      .map(function (task) {
        return renderTask(task);
      })
      .join('');

    restoreInlineEditState();
  }

  function renderTask(task) {
    var textClass = 'task-text';
    if (task.completed) {
      textClass += ' completed';
    }

    var catClass = 'cat-' + task.category;
    var priClass = 'priority-' + task.priority;
    var timerHtml = renderTimer(task);

    return (
      '<li class="task-item ' +
      priClass +
      '" data-id="' +
      task.id +
      '">' +
      '<div class="task-main">' +
      '<input type="checkbox" class="task-check"' +
      (task.completed ? ' checked' : '') +
      '>' +
      '<span class="' +
      textClass +
      '">' +
      escapeHtml(task.title) +
      '</span>' +
      '<div class="task-actions">' +
      '<button class="delete-btn" title="Delete">✕</button>' +
      '</div>' +
      '</div>' +
      '<div class="task-tags">' +
      '<span class="task-category ' +
      catClass +
      '">' +
      task.category +
      '</span>' +
      '<span class="task-priority ' +
      priClass +
      '">' +
      task.priority +
      '</span>' +
      '</div>' +
      timerHtml +
      '</li>'
    );
  }

  function renderTimer(task) {
    if (task.timerSeconds === 0 && !task.timerRunning && task.timerInterval) {
      clearInterval(task.timerInterval);
      task.timerInterval = null;
    }
    var display = formatTime(task.timerSeconds);
    var running = task.timerRunning;
    return (
      '<div class="timer-section">' +
      '<div class="timer-input-group">' +
      '<input type="number" class="timer-min-input" min="0" value="0" placeholder="m">' +
      '<input type="number" class="timer-sec-input" min="0" max="59" value="0" placeholder="s">' +
      '<button class="timer-set-btn" title="Set timer">Set</button>' +
      '</div>' +
      '<span class="timer-display">' +
      display +
      '</span>' +
      '<div class="timer-controls">' +
      '<button class="timer-start"' +
      (running ? ' disabled' : '') +
      '>▶</button>' +
      '<button class="timer-pause"' +
      (running ? '' : ' disabled') +
      '>⏸</button>' +
      '<button class="timer-reset">⏹</button>' +
      '</div>' +
      '</div>'
    );
  }

  function formatTime(totalSeconds) {
    var m = Math.floor(totalSeconds / 60);
    var s = totalSeconds % 60;
    return (
      String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    );
  }

  function timerSet(id, target) {
    var task = getTaskById(id);
    if (!task) return;
    var section = target.closest('.timer-section');
    var minInput = section.querySelector('.timer-min-input');
    var secInput = section.querySelector('.timer-sec-input');
    var mins = parseInt(minInput.value, 10) || 0;
    var secs = parseInt(secInput.value, 10) || 0;
    task.timerSeconds = mins * 60 + secs;
    minInput.value = '0';
    secInput.value = '0';
    render();
  }

  function timerStart(id) {
    var task = getTaskById(id);
    if (!task || task.timerRunning || task.completed) return;
    task.timerRunning = true;
    task.timerInterval = setInterval(function () {
      if (task.timerSeconds <= 0) {
        timerPause(id);
        showNotification('Timer finished for: ' + task.title, 'success');
        render();
        return;
      }
      task.timerSeconds--;
      updateTimerDisplay(id);
    }, 1000);
    render();
  }

  function timerPause(id) {
    var task = getTaskById(id);
    if (!task) return;
    task.timerRunning = false;
    if (task.timerInterval) {
      clearInterval(task.timerInterval);
      task.timerInterval = null;
    }
    render();
  }

  function timerReset(id) {
    var task = getTaskById(id);
    if (!task) return;
    timerPause(id);
    task.timerSeconds = 0;
    render();
  }

  function updateTimerDisplay(id) {
    var displayEl = document.querySelector(
      '.task-item[data-id="' + id + '"] .timer-display'
    );
    if (displayEl) {
      var task = getTaskById(id);
      if (task) {
        displayEl.textContent = formatTime(task.timerSeconds);
      }
    }
  }

  function restoreInlineEditState() {
    var editing = document.querySelector('.task-text.editing');
    if (editing) {
      var id = Number(
        editing.closest('.task-item').dataset.id
      );
      var task = getTaskById(id);
      if (task) {
        editing.contentEditable = true;
        editing.classList.add('editing');
      }
    }
  }

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(text));
    return div.innerHTML;
  }

  function getTaskById(id) {
    for (var i = 0; i < tasks.length; i++) {
      if (tasks[i].id === id) return tasks[i];
    }
    return null;
  }

  function showNotification(message, type) {
    var el = document.createElement('div');
    el.className = 'notification ' + (type || '');
    el.textContent = message;
    elements.notificationContainer.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    }, 3000);
  }

  function toggleDarkMode() {
    var html = document.documentElement;
    var isDark = html.getAttribute('data-theme') === 'dark';
    html.setAttribute('data-theme', isDark ? '' : 'dark');
    elements.darkModeToggle.textContent = isDark ? '🌙' : '☀️';
  }

  async function fetchCategories() {
    showLoading(true);
    try {
      var response = await fetch(
        'https://jsonplaceholder.typicode.com/todos?_limit=5'
      );
      if (!response.ok) throw new Error('Failed to fetch categories');
      var data = await response.json();
      var defaultCategories = ['General', 'Work', 'Personal', 'Urgent', 'Health', 'Education'];
      populateCategories(defaultCategories);
      populateFilterButtons(defaultCategories);
    } catch (error) {
      var fallback = ['General', 'Work', 'Personal', 'Urgent', 'Health', 'Education'];
      populateCategories(fallback);
      populateFilterButtons(fallback);
      showNotification('Could not load categories from API, using defaults.', 'error');
    } finally {
      showLoading(false);
    }
  }

  function populateCategories(categories) {
    elements.categorySelect.innerHTML = categories
      .map(function (cat) {
        return '<option value="' + cat + '">' + cat + '</option>';
      })
      .join('');
  }

  function populateFilterButtons(categories) {
    var allBtn = document.querySelector('.filter-btn[data-category="All"]');
    var html = '';
    html += '<button class="filter-btn active" data-category="All">All</button>';
    categories.forEach(function (cat) {
      html += '<button class="filter-btn" data-category="' + cat + '">' + cat + '</button>';
    });
    elements.filterArea.innerHTML = html;
  }

  function showLoading(state) {
    elements.loadingOverlay.classList.toggle('hidden', !state);
  }

  function exportTasks() {
    var data = JSON.stringify(tasks, function (key, value) {
      if (key === 'timerInterval') return undefined;
      return value;
    }, 2);
    var blob = new Blob([data], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'tasks.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification('Tasks exported as JSON!', 'success');
  }

  function saveToStorage() {
    return new Promise(function (resolve) {
      var data = JSON.stringify(tasks, function (key, value) {
        if (key === 'timerInterval') return undefined;
        return value;
      });
      localStorage.setItem('taskManagerTasks', data);
      resolve();
    });
  }

  function loadFromStorage() {
    return new Promise(function (resolve) {
      try {
        var stored = localStorage.getItem('taskManagerTasks');
        if (stored) {
          var parsed = JSON.parse(stored);
          tasks = parsed.map(function (t) {
            t.timerInterval = null;
            t.timerRunning = false;
            return t;
          });
          nextId =
            tasks.reduce(function (max, t) {
              return t.id > max ? t.id : max;
            }, 0) + 1;
        }
      } catch (error) {
        tasks = [];
      }
      resolve();
    });
  }

  return {
    init: init,
  };
})();

document.addEventListener('DOMContentLoaded', function () {
  TaskManager.init();
});
