/** @type {import('tailwindcss').Config} */
export default {
    content: ['./src/**/*.{html,js,svelte,ts}'],
    theme: {
        extend: {
            colors: {
                surface: {
                    900: '#0f1117',
                    800: '#171923',
                    700: '#1e2130',
                },
                accent: {
                    green: '#22c55e',
                    red: '#ef4444',
                    yellow: '#eab308',
                    blue: '#3b82f6',
                },
            },
            fontFamily: {
                mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
            },
        },
    },
    plugins: [],
};
