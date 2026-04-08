/* =========================================================================
   ITB Sostenible - Lògica de la Calculadora Energètica (Fase 3)
   Grup 7: Walid & Roger
   ========================================================================= */

// =========================================
// 1. CONSTANTS I CONFIGURACIÓ
// =========================================
const mesosEscolars = [8, 9, 10, 11, 0, 1, 2, 3, 4, 5]; // De Setembre (8) a Juny (5)

// Cicles estacionals (Factors de multiplicació respecte a la mitjana)
// Aquestes dades compleixen el requisit d'incloure pics segons les estacions
const estacionalitat = {
    elec: [1.4, 1.3, 1.1, 0.9, 0.8, 0.7, 0.5, 0.4, 0.9, 1.1, 1.3, 1.5], // Pics hivern (calefacció/llum)
    aigua: [0.8, 0.8, 0.9, 1.0, 1.2, 1.4, 1.6, 1.6, 1.2, 1.0, 0.9, 0.8], // Pics estiu (reg, calor)
    paper: [0.9, 1.2, 1.1, 1.0, 1.2, 1.3, 0.1, 0.1, 1.5, 1.2, 1.1, 1.0], // Pics inici curs i exàmens
    neteja: [1.0, 1.0, 1.0, 1.0, 1.0, 1.1, 0.3, 0.3, 1.3, 1.1, 1.1, 1.0] // Constant curs, cau a l'estiu
};

// =========================================
// 2. MOTOR DE CÀLCUL
// =========================================
function generarInforme(aplicarMillora) {
    // Capturar les dades actuals del formulari HTML
    const dadesBase = {
        elec: parseFloat(document.getElementById('baseElec').value) || 0,
        aigua: parseFloat(document.getElementById('baseAigua').value) || 0,
        paper: parseFloat(document.getElementById('baseOficina').value) || 0,
        neteja: parseFloat(document.getElementById('baseNeteja').value) || 0
    };

    // Factor per a l'acció de reducció del 30% en 3 anys
    const factorReduccio = aplicarMillora ? 0.70 : 1.0;
    const resultats = {};

    // Iterar per cada indicador (Electricitat, Aigua, Paper, Neteja)
    Object.keys(dadesBase).forEach(key => {
        let sumaAny = 0;
        let sumaCurs = 0;

        // Calcular mes a mes per aplicar la corba d'estacionalitat
        estacionalitat[key].forEach((factor, mes) => {
            // Incorporar variabilitat mensual (±5%) requerida a la rúbrica
            let variabilitatAleatoria = 1 + (Math.random() * 0.1 - 0.05);

            // Fórmula final del mes
            let valorMes = dadesBase[key] * factor * variabilitatAleatoria * factorReduccio;

            // Acumular el total anual (12 mesos)
            sumaAny += valorMes;

            // Acumular només si és un mes del període escolar
            if (mesosEscolars.includes(mes)) {
                sumaCurs += valorMes;
            }
        });

        // Guardar els resultats (Genera els 8 càlculs diferents)
        resultats[key] = { any: sumaAny, curs: sumaCurs };
    });

    // Enviar els resultats a la interfície per pintar-los
    render(resultats, aplicarMillora);
}

// =========================================
// 3. RENDERITZAT VISUAL (Injecció al DOM)
// =========================================
function render(res, esMillora) {
    const container = document.getElementById('grid-resultats');

    // Configuració visual de noms i unitats
    const configVisual = {
        elec: { nom: 'Electricitat', unitat: 'kWh' },
        aigua: { nom: 'Aigua', unitat: 'm³' },
        paper: { nom: 'Consumibles Oficina', unitat: 'kg' },
        neteja: { nom: 'Productes Neteja', unitat: 'L' }
    };

    // Canviar el títol dinàmicament
    document.getElementById('titol-resultats').innerText = esMillora
        ? "🌱 Resultats amb Millora del 30% (Economia Circular)"
        : "📊 Consum Estimat (Escenari Actual)";

    container.innerHTML = "";

    // Injecció de les 8 targetes de resultats
    Object.keys(res).forEach(key => {
        const dades = configVisual[key];

        // Targeta 1: Projecció Anual
        container.innerHTML += `
            <div class="result-card">
                <h4>${dades.nom} (Any)</h4>
                <p class="value">${res[key].any.toFixed(1)} <span>${dades.unitat}</span></p>
                <small>Projecció anual complerta (12 mesos)</small>
            </div>
        `;

        // Targeta 2: Projecció Curs Escolar
        container.innerHTML += `
            <div class="result-card highlight">
                <h4>${dades.nom} (Curs)</h4>
                <p class="value">${res[key].curs.toFixed(1)} <span>${dades.unitat}</span></p>
                <small>Projecció lectiva (Setembre-Juny)</small>
            </div>
        `;
    });
}

// =========================================
// 4. EXPORTACIÓ A PDF
// =========================================
function exportarPDF() {
    window.print();
}

// =========================================
// 5. CONNEXIÓ AMB FASE 1/2 (Lectura JSON)
// =========================================
async function carregarDadesJSON() {
    try {
        // Cridem al fitxer dataclean1.json creat prèviament
        const response = await fetch('assets/data/dataclean1.json');

        if (!response.ok) {
            throw new Error("No s'ha pogut trobar el fitxer JSON.");
        }

        const data = await response.json();
        console.log("✅ Dades de la Fase 1 carregades correctament (Grup 7):", data);

        // Extreure l'energia diària de la categoria "Energy & Photovoltaic" (CAT01)
        if (data.categories && data.categories[0].metrics) {
            const energiaDiaria = data.categories[0].metrics.daily_avg_yield_kwh; // Ex: 45.85
            const energiaMensual = energiaDiaria * 30; // Passem a mensual perquè la calculadora ho necessita

            // Inyectar el valor real directament a l'input de l'HTML
            document.getElementById('baseElec').value = energiaMensual.toFixed(0);
            console.log(`🔌 Electricitat actualitzada des del JSON: ${energiaMensual.toFixed(0)} kWh/mes`);
        }

    } catch (error) {
        // Nota: Si l'alumne obre el fitxer HTML fent doble clic sense usar un Live Server,
        // el navegador bloquejarà el fetch per seguretat (CORS). Aquí capturem l'error perquè la web no es trenqui.
        console.warn("⚠️ Carregant dades per defecte de l'HTML. (Obre amb Live Server per llegir el JSON local). Detall: " + error.message);
    } finally {
        // Un cop importat el JSON (o si ha fallat), generem l'informe inicial
        generarInforme(false);
    }
}

// =========================================
// 6. INICIALITZACIÓ
// =========================================
window.onload = () => {
    carregarDadesJSON();
};

/* =========================================================================
   ITB Sostenible - Lògica Millorada (Fase 3)
   ========================================================================= */

// Factores de emisión (Aproximados para España/Cataluña)
const FACTORS_EMISSIO = {
    elec: 0.25,  // kg CO2 por kWh
    aigua: 0.91, // kg CO2 por m3 (incluye bombeo y depuración)
    paper: 1.2,  // kg CO2 por kg de papel virgen
    neteja: 1.5  // kg CO2 por litro de químico
};

// ... (tus constantes de meses y estacionalidad se mantienen igual)

function generarInforme(aplicarPla) {
    const base = {
        elec: parseFloat(document.getElementById('baseElec').value) || 0,
        aigua: parseFloat(document.getElementById('baseAigua').value) || 0,
        paper: parseFloat(document.getElementById('baseOficina').value) || 0,
        neteja: parseFloat(document.getElementById('baseNeteja').value) || 0
    };

    const reduccio = aplicarPla ? 0.70 : 1.0; // Reducción del 30% si el plan está activo
    let html = `
        <table class="styled-table">
            <thead>
                <tr>
                    <th>Mes</th>
                    <th>Electricitat (kWh)</th>
                    <th>Aigua (m³)</th>
                    <th>CO2 Estimat (kg)</th>
                </tr>
            </thead>
            <tbody>`;

    let totalCO2 = 0;

    mesosEscolars.forEach(mesIdx => {
        const mElec = (base.elec * estacionalitat.elec[mesIdx] * reduccio).toFixed(1);
        const mAigua = (base.aigua * estacionalitat.aigua[mesIdx] * reduccio).toFixed(1);

        // Cálculo de CO2 mensual
        const co2Mes = (mElec * FACTORS_EMISSIO.elec) + (mAigua * FACTORS_EMISSIO.aigua);
        totalCO2 += co2Mes;

        const nomMes = new Date(2024, mesIdx).toLocaleString('ca', { month: 'long' });

        html += `
            <tr>
                <td>${nomMes.charAt(0).toUpperCase() + nomMes.slice(1)}</td>
                <td>${mElec}</td>
                <td>${mAigua}</td>
                <td><strong>${co2Mes.toFixed(2)}</strong></td>
            </tr>`;
    });

    html += `</tbody></table>`;

    // Añadir un resumen de impacto al final
    html += `
        <div class="card-eco-impact" style="margin-top: 20px; padding: 20px; background: #e0f2fe; border-radius: 12px; border-left: 5px solid #0369a1;">
            <h4>🌱 Resum d'Impacte Anual</h4>
            <p>Emissions totals de CO2: <strong>${totalCO2.toFixed(2)} kg</strong></p>
            ${aplicarPla ? '<p style="color: green;"><strong>¡Objectiu -30% assolit amb mesures d\'Economia Circular!</strong></p>' : ''}
        </div>
    `;

    document.getElementById('grid-resultats').innerHTML = html;
    document.getElementById('titol-resultats').innerText = aplicarPla ? "Projecció: Pla de Sostenibilitat (-30%)" : "Resultats: Escenari Actual";
}