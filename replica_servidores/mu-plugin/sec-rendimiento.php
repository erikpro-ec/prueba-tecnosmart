<?php
/**
 * Plugin Name: SERVIDORES.EC - Rendimiento (quita CSS/JS que no se usan)
 * Sube este archivo a wp-content/mu-plugins/. Para revertir, borralo.
 */
// Emojis y embeds: scripts y estilos que este sitio no usa.
remove_action('wp_head', 'print_emoji_detection_script', 7);
remove_action('wp_print_styles', 'print_emoji_styles');
remove_action('wp_head', 'wp_oembed_add_discovery_links');
add_action('wp_enqueue_scripts', function () {
    if (is_admin()) { return; }
    // CSS de bloques de Gutenberg: solo donde hay entradas del blog con bloques.
    if (!is_singular('post')) {
        foreach (array('wp-block-library', 'wp-block-library-theme', 'wc-blocks-style', 'wc-blocks-vendors-style', 'global-styles', 'classic-theme-styles') as $h) {
            wp_dequeue_style($h);
        }
    }
    wp_dequeue_script('wp-embed');
}, 100);
add_action('wp_default_scripts', function ($s) {
    // jQuery Migrate no hace falta con plugins actualizados.
    if (!is_admin() && isset($s->registered['jquery'])) {
        $s->registered['jquery']->deps = array_diff($s->registered['jquery']->deps, array('jquery-migrate'));
    }
});

// Pie de página: reemplaza el crédito del tema por el de SERVIDORES.EC.
add_action('template_redirect', function () {
    if (is_admin() || wp_doing_ajax() || is_feed()) { return; }
    ob_start(function ($html) {
        return preg_replace(
            '#Theme by\s*<a[^>]*envothemes\.com[^>]*>EnvoThemes</a>#i',
            '© ' . date('Y') . ' SERVIDORES.EC · División de infraestructura TI de Tecnosmart · Guayaquil, Ecuador',
            $html
        );
    });
}, 1);
