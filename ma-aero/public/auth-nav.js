(function () {
    function getNavList() {
        return document.querySelector('#navLinks ul');
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    window.maAeroAuth = {
        user: null,
        ready: fetch('/api/auth/me', { credentials: 'same-origin' })
            .then(function (res) {
                return res.ok ? res.json() : { user: null };
            })
            .then(function (data) {
                var user = data && data.user ? data.user : null;
                window.maAeroAuth.user = user;
                renderNavAuth(user);
                return user;
            })
            .catch(function () {
                renderNavAuth(null);
                return null;
            }),
    };

    function renderNavAuth(user) {
        var ul = getNavList();
        if (!ul) return;

        var existingAuth = ul.querySelectorAll('.nav-auth-item');
        existingAuth.forEach(function (el) {
            el.remove();
        });

        var currentPath = window.location.pathname.split('/').pop() || 'index.html';

        if (!user) {
            var li = document.createElement('li');
            li.className = 'nav-auth-item';
            var activeClass = currentPath === 'login.html' ? ' active-link' : '';
            li.innerHTML = '<a href="login.html" class="nav-login-btn' + activeClass + '">Login</a>';
            ul.appendChild(li);
            return;
        }

        if (user.role === 'admin') {
            var adminLi = document.createElement('li');
            adminLi.className = 'nav-auth-item';
            var adminActive = currentPath === 'admin.html' ? ' active-link' : '';
            adminLi.innerHTML = '<a href="admin.html" class="' + adminActive.trim() + '">Admin</a>';
            ul.appendChild(adminLi);
        } else {
            var myLi = document.createElement('li');
            myLi.className = 'nav-auth-item';
            var myActive = currentPath === 'my-quotes.html' ? ' active-link' : '';
            myLi.innerHTML = '<a href="my-quotes.html" class="' + myActive.trim() + '">My Quotes</a>';
            ul.appendChild(myLi);
        }

        var logoutLi = document.createElement('li');
        logoutLi.className = 'nav-auth-item';
        logoutLi.innerHTML =
            '<a href="#logout" class="nav-logout-btn" title="Signed in as ' +
            escapeHtml(user.email) +
            '">Logout</a>';
        logoutLi.querySelector('a').addEventListener('click', function (e) {
            e.preventDefault();
            fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).then(function () {
                window.location.href = 'index.html';
            });
        });
        ul.appendChild(logoutLi);
    }
})();
