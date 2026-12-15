<?php
/**
 * Plugin Name: SERVIDORES.EC - Cotizacion (WhatsApp, precios Desde + IVA, ficha de producto)
 * Sube este archivo a wp-content/mu-plugins/. Para quitarlo, borralo.
 */
if (!defined('ABSPATH')) { exit; }
const SEC_WA = '593985085101';
// Precio: "Desde $X + IVA" en todo el sitio; sin precio => "Precio a cotizar".
add_filter('woocommerce_get_price_html', function ($html, $product) {
    if ($html === '' || $html === null) { return '<span class="sec-desde">Precio a cotizar</span>'; }
    if (strpos($html, 'sec-desde') !== false) { return $html; }
    return '<span class="sec-desde" style="font-size:.8em;font-weight:600">Desde </span>' . $html;
}, 20, 2);
// Ficha de producto: boton de contacto por WhatsApp ANTES del precio.
add_action('woocommerce_single_product_summary', function () {
    global $product;
    if (!$product) { return; }
    $txt = 'Hola, quiero cotizar: ' . $product->get_name() . ($product->get_sku() ? ' (SKU ' . $product->get_sku() . ')' : '') . ' ' . get_permalink($product->get_id());
    echo '<a class="sec-btn-wa-precio" href="https://wa.me/' . SEC_WA . '?text=' . rawurlencode($txt) . '" target="_blank" rel="noopener" style="display:inline-block;margin:0 0 10px;padding:12px 20px;background:#128045;color:#fff;border-radius:10px;font-weight:700;text-decoration:none">Contacto por WhatsApp</a>';
}, 9);
// Licencias de software (meta _sec_licencia): bloque "Bajo pedido rápido" ANTES de la descripción corta, entrega digital y aviso académico.
add_action('woocommerce_single_product_summary', function () {
    global $product;
    if (!$product || !$product->get_meta('_sec_licencia')) { return; }
    $ent = $product->get_meta('entrega_estimada') ?: 'Licencia digital · entrega por correo en 1 a 2 días hábiles';
    echo '<div class="sec-lic" style="border:2px solid #13C4E3;background:#eefbfe;border-radius:12px;padding:12px 16px;margin:10px 0 14px;color:#0B2545">'
       . '<div style="font:700 18px/1.2 \'Space Grotesk\',Inter,sans-serif">⚡ Bajo pedido rápido</div>'
       . '<div style="font-size:14px;margin-top:4px">Licencia digital · entrega por correo en 1 a 2 días hábiles</div></div>';
    if ($product->get_meta('_sec_academico')) {
        echo '<div class="sec-acad" style="border-left:4px solid #b45309;background:#fff7ed;padding:8px 12px;margin:0 0 12px;font-weight:700;color:#7c2d12">🎓 Solo para instituciones educativas</div>';
    }
    $mn = (int) $product->get_meta('_sec_min_qty'); $mx = (int) $product->get_meta('_sec_max_qty');
    if ($mx) { echo '<div style="font-size:13px;color:#334155;margin:0 0 12px">Cantidad por organización: ' . ($mn > 1 ? 'mínimo ' . $mn . ' y ' : '') . 'máximo ' . $mx . '.</div>'; }
}, 19);
// Cantidad mínima y máxima por producto (metas _sec_min_qty / _sec_max_qty), sin plugins.
add_filter('woocommerce_quantity_input_args', function ($a, $product) {
    $mn = (int) $product->get_meta('_sec_min_qty'); $mx = (int) $product->get_meta('_sec_max_qty');
    if ($mn > 1) { $a['min_value'] = $mn; if (empty($a['input_value']) || $a['input_value'] < $mn) $a['input_value'] = $mn; }
    if ($mx) { $a['max_value'] = $mx; }
    return $a;
}, 20, 2);
add_filter('woocommerce_add_to_cart_validation', function ($ok, $pid, $qty) {
    $p = wc_get_product($pid); if (!$p) return $ok;
    $mn = (int) $p->get_meta('_sec_min_qty'); $mx = (int) $p->get_meta('_sec_max_qty'); $en = 0;
    if (WC()->cart) foreach (WC()->cart->get_cart() as $it) if ($it['product_id'] == $pid) $en += $it['quantity'];
    if ($mn > 1 && $qty + $en < $mn) { wc_add_notice('La cantidad mínima para este producto es ' . $mn . '.', 'error'); return false; }
    if ($mx && $qty + $en > $mx) { wc_add_notice('La cantidad máxima por organización para este producto es ' . $mx . '.', 'error'); return false; }
    return $ok;
}, 20, 3);
add_action('woocommerce_check_cart_items', function () {
    foreach (WC()->cart->get_cart() as $k => $it) {
        $p = $it['data']; $mn = (int) $p->get_meta('_sec_min_qty'); $mx = (int) $p->get_meta('_sec_max_qty');
        if ($mn > 1 && $it['quantity'] < $mn) wc_add_notice($p->get_name() . ': la cantidad mínima es ' . $mn . '.', 'error');
        if ($mx && $it['quantity'] > $mx) wc_add_notice($p->get_name() . ': la cantidad máxima por organización es ' . $mx . '.', 'error');
    }
});
// Redirecciones 301 de slugs originales que WordPress perdió al acortar dos veces (lote 2 QNAP).
add_action('template_redirect', function () {
    $m = array('nas-qnap-ts-h1290fx-escritorio-all-flash-12-bahias-amd-epyc-7232p-64gb-ecc-2x-25gbe-sfp28-y-2x-2-5gbe' => 'nas-qnap-ts-h1290fx-12bahias', 'nas-qnap-ts-233-escritorio-2-bahias-arm-cortex-a55-4-nucleos-2gb-ddr4-1gbe' => 'nas-qnap-ts-233-2bahias', 'nas-qnap-ts-264-escritorio-2-bahias-intel-4-nucleos-8gb-ddr4-2x-2-5gbe' => 'nas-qnap-ts-264-2bahias', 'nas-qnap-ts-1655-escritorio-16-bahias-intel-atom-c5125-8-nucleos-28-ghz-8gb-ddr4-2-5gbe' => 'nas-qnap-ts-1655', 'nas-qnap-ts-873a-escritorio-8-bahias-amd-ryzen-v1500b-4-nucleos-8-hilos-22-ghz-8gb-2x-2-5gbe' => 'nas-qnap-ts-873a', 'nas-qnap-ts-673a-escritorio-6-bahias-amd-ryzen-v1500b-4-nucleos-8-hilos-22-ghz-8gb-2x-2-5gbe' => 'nas-qnap-ts-673a-6bahias', 'nas-qnap-ts-473a-escritorio-4-bahias-amd-ryzen-v1500b-4-nucleos-8-hilos-22-ghz-8gb-2x-2-5gbe' => 'nas-qnap-ts-473a', 'nas-qnap-ts-664-escritorio-6-bahias-intel-4-nucleos-8gb-ddr4-2x-2-5gbe' => 'nas-qnap-ts-664-6bahias', 'almacenamiento-dell-powerstore-500-all-flash-nvme-bloque-archivo-y-vvols' => 'nas-dell-powerstore-500');
    if (!is_404()) return;
    $p = trim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/');
    if (preg_match('#^product/([^/]+)$#', $p, $x) && isset($m[$x[1]])) { wp_redirect(home_url('/product/' . $m[$x[1]] . '/'), 301); exit; }
});
// ===== Traducción al español (Ecuador) de textos del tema Envo One y de plugins que no traen paquete de idioma =====
// 1) Filtro gettext: solo cambia una cadena si sigue en inglés (no pisa traducciones existentes).
function sec_tr_map() {
    return array(
        'Skip to the content' => 'Saltar al contenido', 'My Account' => 'Mi cuenta', 'Cart' => 'Carrito', 'Compare' => 'Comparar',
        'All Categories' => 'Todas las categorías', 'Search products...' => 'Buscar productos...', 'Search products…' => 'Buscar productos…',
        'Visit Author Page' => 'Ver la página del autor', 'Previous Post' => 'Entrada anterior', 'Next Post' => 'Entrada siguiente',
        'Previous' => 'Anterior', 'Next' => 'Siguiente', 'Reply' => 'Responder', 'Posts pagination' => 'Paginación de entradas',
        'Nothing here' => 'No hay nada aquí', 'It looks like nothing was found at this location. Maybe try a search?' => 'Parece que no se encontró nada en esta ubicación. ¿Probamos con una búsqueda?',
        'Brand:' => 'Marca:', 'View comparison' => 'Ver comparación',
        'Select at least 2 products<br>to compare' => 'Selecciona al menos 2 productos<br>para comparar', 'Select at least 2 products to compare' => 'Selecciona al menos 2 productos para comparar',
        'Select at least %s products to compare' => 'Selecciona al menos %s productos para comparar',
        'Your cart is currently empty!' => '¡Tu carrito está vacío!', 'New in store' => 'Novedades en la tienda', 'NEW!' => '¡NUEVO!',
        'Page %s' => 'Página %s', 'Results for "%s"' => 'Resultados para "%s"', 'Results for: %s' => 'Resultados para: %s', 'Search Results for: %s' => 'Resultados de búsqueda para: %s',
        'Add to cart: &ldquo;%s&rdquo;' => 'Añadir al carrito: &ldquo;%s&rdquo;', 'Add to cart: “%s”' => 'Añadir al carrito: “%s”',
        '&ldquo;%s&rdquo; has been added to your cart' => '&ldquo;%s&rdquo; se ha añadido a tu carrito', '“%s” has been added to your cart' => '“%s” se ha añadido a tu carrito',
        '%s has been added to your cart.' => '%s se ha añadido a tu carrito.', 'Product Details' => 'Detalles del producto', 'Full screen image' => 'Imagen a pantalla completa',
        'Only numbers and phone characters (#, -, *, etc) are accepted.' => 'Solo se aceptan números y caracteres de teléfono (#, -, *, etc.).',
        'Add to wishlist' => 'Añadir a la lista de deseos', 'Browse wishlist' => 'Ver lista de deseos', 'Uncategorized' => 'Sin categoría',
        'Recent Posts' => 'Entradas recientes', 'Recent Comments' => 'Comentarios recientes', 'Archives' => 'Archivos', 'Categories' => 'Categorías',
        'Read more' => 'Leer más', 'Leave a Reply' => 'Deja una respuesta', 'Search' => 'Buscar', 'Home' => 'Inicio', 'Shop' => 'Tienda', 'Menu' => 'Menú',
        'Sale!' => '¡Oferta!', 'Out of stock' => 'Agotado', 'Quick View' => 'Vista rápida', 'Sort by' => 'Ordenar por', 'Filter' => 'Filtrar',
    );
}
add_filter('gettext', function ($t, $o) { static $m = null; if ($m === null) { $m = sec_tr_map(); } return ($t === $o && isset($m[$o])) ? $m[$o] : $t; }, 20, 2);
add_filter('gettext_with_context', function ($t, $o) { static $m = null; if ($m === null) { $m = sec_tr_map(); } return ($t === $o && isset($m[$o])) ? $m[$o] : $t; }, 20, 2);
// 2) Respaldo para textos escritos directo en el HTML del tema (no pasan por gettext). Solo reemplaza frases completas y delimitadas.
add_action('template_redirect', function () {
    if (is_admin() || is_feed() || wp_doing_ajax() || (defined('REST_REQUEST') && REST_REQUEST) || is_embed()) { return; }
    ob_start(function ($h) {
        if (strlen($h) < 500 || stripos($h, '<html') === false) { return $h; }
        $r = array(
            'placeholder="Search products..."' => 'placeholder="Buscar productos..."', '>All Categories<' => '>Todas las categorías<', '>Skip to the content<' => '>Saltar al contenido<',
            'data-tooltip="My Account" title="My Account"' => 'data-tooltip="Mi cuenta" title="Mi cuenta"', 'data-tooltip="Cart"' => 'data-tooltip="Carrito"', 'title="Cart"' => 'title="Carrito"',
            'data-tooltip="Compare"' => 'data-tooltip="Comparar"', 'title="Compare"' => 'title="Comparar"', 'title="Visit Author Page"' => 'title="Ver la página del autor"',
            'aria-label="Posts pagination"' => 'aria-label="Paginación de entradas"', '>Posts pagination<' => '>Paginación de entradas<', 'aria-label="Product Details"' => 'aria-label="Detalles del producto"',
            'aria-label="Full screen image"' => 'aria-label="Imagen a pantalla completa"', '>Nothing here<' => '>No hay nada aquí<', '>Reply</a>' => '>Responder</a>', '>Previous</' => '>Anterior</', '>Next</' => '>Siguiente</',
            'Select at least 2 products<br>to compare' => 'Selecciona al menos 2 productos<br>para comparar', ' View comparison ' => ' Ver comparación ', '>View comparison<' => '>Ver comparación<',
            'title="Only numbers and phone characters (#, -, *, etc) are accepted."' => 'title="Solo se aceptan números y caracteres de teléfono (#, -, *, etc.)."',
            'It looks like nothing was found at this location. Maybe try a search?' => 'Parece que no se encontró nada en esta ubicación. ¿Probamos con una búsqueda?',
            ' has been added to your cart' => ' se ha añadido a tu carrito', 'aria-label="Add to cart: ' => 'aria-label="Añadir al carrito: ', '>Brand: <' => '>Marca: <', 'Brand: <a' => 'Marca: <a',
            '<h2 class="wp-block-heading">Archives</h2>' => '<h2 class="wp-block-heading">Archivos</h2>',
        );
        $h = strtr($h, $r);
        $h = preg_replace('/>\s*View comparison\s*</', '>Ver comparación<', $h);
        $h = str_replace(array('"button_text":"Compare"', '"Previous slide"', '"Next slide"'), array('"button_text":"Comparar"', '"Diapositiva anterior"', '"Diapositiva siguiente"'), $h);
        $h = preg_replace('/aria-label="Page (\d+)"/', 'aria-label="Página $1"', $h);
        $h = preg_replace('/Results for &quot;([^&]*)&quot;|Results for "([^"<]*)"/', 'Resultados para "$1$2"', $h);
        return $h;
    });
}, 1);
// Fichas de producto: sin barra lateral derecha, contenido a todo el ancho.
// Datos estructurados del producto: número de parte (mpn) y marca desde el catálogo, para Google y agentes de IA.
add_filter('woocommerce_structured_data_product', function ($markup, $product) {
    $mpn = trim((string) $product->get_meta('_ts_mpn'));
    if ($mpn === '' && preg_match('/^(\d{3}-[A-Z0-9]{4}|[A-Z0-9]{5,7}-[A-Z0-9]{3}|0B\d{5})$/', (string) $product->get_sku())) $mpn = $product->get_sku();
    if ($mpn !== '') $markup['mpn'] = $mpn;
    if (empty($markup['brand'])) {
        $t = get_the_terms($product->get_id(), 'product_brand');
        if ($t && !is_wp_error($t)) $markup['brand'] = array('@type' => 'Brand', 'name' => $t[0]->name);
    }
    return $markup;
}, 20, 2);

add_filter('is_active_sidebar', function ($active, $id) {
    return (function_exists('is_product') && is_product() && $id === 'envo-one-right-sidebar') ? false : $active;
}, 10, 2);
add_action('wp_footer', function () {
    if (is_admin()) { return; }
    echo <<<'SECFRONT'
<style>
body.single-product #sidebar{display:none!important}body.single-product .envo-content.col-md-9,body.single-product .envo-content.woo-content{flex:0 0 100%!important;max-width:100%!important;width:100%!important}
.specs{width:100%;border-collapse:collapse;font-size:14px;margin:12px 0}.specs th,.specs td{border:1px solid #e3e8ef;padding:8px 10px;text-align:left;vertical-align:top}.specs th{background:#f4f8fb;color:#0B2545;width:34%}.specs tr:nth-child(even) td{background:#fafcfe}@media(max-width:600px){.specs,.specs tbody,.specs tr,.specs th,.specs td{display:block;width:100%;box-sizing:border-box}.specs th{border-bottom:0}.specs td{border-top:0;margin-bottom:6px}}
#sec-wa{position:fixed;right:18px;bottom:18px;z-index:99999;display:flex;align-items:center;gap:8px;background:#128045;color:#fff!important;padding:12px 18px;border-radius:999px;font:700 15px/1 Inter,system-ui,sans-serif;text-decoration:none;box-shadow:0 6px 18px rgba(0,0,0,.25)}
#sec-wa:hover{filter:brightness(.92)}#sec-wa svg{width:22px;height:22px;fill:#fff}
.sec-btn{display:block;width:100%;box-sizing:border-box;text-align:center;padding:14px 16px;border-radius:10px;font-weight:700;text-decoration:none!important;margin:10px 0}
.sec-btn.p{background:#128045;color:#fff!important}.sec-btn.s{background:#fff;color:#0B2545!important;border:2px solid #0B2545}
.sec-info{border:1px solid #e3e8ef;border-radius:10px;padding:12px 14px;margin:12px 0;font-size:14px;color:#0B2545;background:#f7fafc}.sec-info li{margin:4px 0;list-style:none}
body.single-product .single_add_to_cart_button{background:#8a94a3!important;color:#fff!important;font-size:13px!important;padding:8px 14px!important}
#sec-tip{position:fixed;z-index:100000;background:#0B2545;color:#fff;padding:8px 12px;border-radius:8px;font:600 13px/1.3 Inter,system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.25);pointer-events:none;display:none;white-space:nowrap}
#sec-tip b{color:#13C4E3}
</style>
<script>
(function(){
var WA="593985085101",COT="/cotiza-tu-proyecto/";
function wa(t){return "https://wa.me/"+WA+"?text="+encodeURIComponent(t);}
function ready(f){document.readyState!="loading"?f():document.addEventListener("DOMContentLoaded",f);}
ready(function(){
 var isP=document.body.classList.contains("single-product"),isH=document.body.classList.contains("home");
 var msg=isH?"Hola, quiero cotizar un proyecto":"Hola, quiero cotizar un proyecto (página: "+location.href+")";
 var title,sku;
 if(isP){var h=document.querySelector("h1.product_title,h1.entry-title");title=h?h.textContent.trim():document.title;var s=document.querySelector(".sku");sku=s?s.textContent.trim():"";
  msg="Hola, quiero cotizar: "+title+(sku&&sku!="N/A"?" (SKU "+sku+")":"")+" "+location.href;}
 var a=document.createElement("a");a.id="sec-wa";a.href=wa(msg);a.target="_blank";a.rel="noopener";
 a.innerHTML='<svg viewBox="0 0 32 32"><path d="M16 3C9 3 3.4 8.6 3.4 15.5c0 2.4.7 4.7 1.9 6.6L3 29l7.100-1.800a12.600 12.600 0 0 0 5.900 1.500c7 0 12.600-5.600 12.600-12.500S23 3 16 3zm6.600 17.500c-.3.8-1.600 1.500-2.200 1.600-.6.100-1.300.1-2.100-.1-.5-.2-1.200-.4-2-.8-3.500-1.500-5.800-5-6-5.300-.2-.2-1.400-1.900-1.400-3.600s.9-2.500 1.200-2.900c.3-.3.600-.4.800-.4h.6c.2 0 .5-.1.700.5l1 2.500c.1.200.1.400 0 .6l-.4.600-.5.600c-.2.200-.4.400-.2.800.2.400 1 1.600 2.100 2.600 1.400 1.200 2.600 1.600 3 1.800.4.200.6.100.8-.1l1.100-1.300c.3-.4.500-.3.900-.2l2.300 1.100c.4.200.6.300.7.400.1.200.1.800-.2 1.600z"/></svg>¿Hablamos?';
 document.body.appendChild(a);
 if(isP){
  var f=document.querySelector("form.cart"),box=document.querySelector(".summary,.entry-summary");
  var st=document.querySelector("p.stock");var bajo=document.body.innerHTML.indexOf("available-on-backorder")>-1||(st&&/backorder|reserva|pedido/i.test(st.className+st.textContent));
  if(st&&bajo)st.textContent="Bajo pedido · En tránsito";
  var out=document.querySelector("p.stock.out-of-stock");if(out)out.textContent="Bajo pedido · En tránsito";
  var ent=document.querySelector(".sec-lic")?"Licencia digital · entrega por correo en 1 a 2 días hábiles.":(bajo||out)?"Bajo pedido · En tránsito. El plazo de entrega es estimado y se confirma al cotizar.":"Entrega inmediata, sujeta a confirmación de stock.";
  var w=document.createElement("div");
  w.innerHTML='<a class="sec-btn p" target="_blank" rel="noopener" href="'+wa(msg)+'">Cotizar este equipo por WhatsApp</a><a class="sec-btn s" href="'+COT+'">Cotizar solución completa</a><ul class="sec-info"><li>🚚 '+ent+'</li><li>🛡️ Garantía local del fabricante y de SERVIDORES.EC.</li><li>📦 Envío gratis desde $999.</li></ul>';
  if(box&&!box.querySelector(".sec-btn")){var pr=box.querySelector(".price");if(!pr&&!/\d/.test((box.querySelector(".price")||{}).textContent||"")){var np=document.createElement("p");np.style.cssText="font-weight:700;font-size:20px;color:#0B2545";np.textContent="Precio a cotizar";if(box.querySelector("h1"))box.querySelector("h1").after(np);}
   (f&&f.parentNode?f.parentNode:box).insertBefore(w,f||null);}
  document.querySelectorAll(".related h2,.related-products h2,section.related > h2").forEach(function(h){h.textContent="Completa tu solución";});
 }
 function amt(p){var e=p.querySelector("ins .woocommerce-Price-amount")||p.querySelector(".woocommerce-Price-amount");return e;}
 function num(e){var t=(e.textContent||"").replace(/[^0-9.,]/g,"");if(!t)return null;var c=t.lastIndexOf(","),d=t.lastIndexOf(".");
  if(c>-1&&d>-1){t=c>d?t.replace(/\./g,"").replace(",","."):t.replace(/,/g,"");}
  else if(c>-1){t=/,\d{1,2}$/.test(t)?t.replace(",","."):t.replace(/,/g,"");}
  else if(d>-1){t=/\.\d{1,2}$/.test(t)?t:t.replace(/\./g,"");}
  var v=parseFloat(t);return isNaN(v)?null:v;}
 function eur(v){return v.toLocaleString("de-DE",{minimumFractionDigits:2,maximumFractionDigits:2});}
 function fix(){document.querySelectorAll(".price").forEach(function(p){if(p.dataset.sec)return;var e=amt(p);if(!e||num(e)===null)return;p.dataset.sec=1;
  if(!/^\s*Desde/i.test(p.textContent)){var sp=document.createElement("span");sp.textContent="Desde ";sp.style.cssText="font-size:.8em;font-weight:600";p.insertBefore(sp,p.firstChild);}});}
 fix();new MutationObserver(fix).observe(document.body,{childList:true,subtree:true});
 var tip=document.createElement("div");tip.id="sec-tip";document.body.appendChild(tip);
 document.addEventListener("mouseover",function(ev){var p=ev.target.closest&&ev.target.closest(".price");if(!p){tip.style.display="none";return;}var e=amt(p),v=e&&num(e);if(v===null||!e)return;
  var fin=eur(Math.round(v*115)/100);
  tip.innerHTML="Con IVA 15 %: <b>$"+fin+"</b><br><small>IVA: $"+eur(Math.round(v*15)/100)+"</small>";tip.style.display="block";
  var r=p.getBoundingClientRect();tip.style.top=Math.max(8,r.top+r.height/2-22)+"px";var l=r.right+12;if(l+190>innerWidth)l=Math.max(8,r.left-190);tip.style.left=l+"px";});
 document.addEventListener("scroll",function(){tip.style.display="none";},{passive:true});
});
})();
</script>

SECFRONT;
}, 99);
