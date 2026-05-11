const cds = require('@sap/cds');
const axios = require('axios');

module.exports = cds.service.impl(async function() {

    // Ortak AFAD veri çekme fonksiyonu
    async function fetchAfad(start, end, province) {
        let url = `https://servisnet.afad.gov.tr/apigateway/deprem/apiv2/event/filter?start=${start}&end=${end}&orderby=timedesc`;
        if (province && province !== 'ALL') {
            url += `&province=${encodeURIComponent(province)}`;
        }
        console.log('AFAD URL:', url);
        const response = await axios.get(url, {
            headers: { 'User-Agent': 'SAPApp/1.0', 'Accept': 'application/json' }
        });
        return response.data.map(item => ({
            eventID:   item.eventID || Math.random().toString(36).substr(2, 9),
            location:  item.location || 'Bilinmeyen',
            magnitude: parseFloat(item.magnitude) || 0.0,
            depth:     parseFloat(item.depth) || 0.0,
            date:      item.date || new Date().toISOString(),
            latitude:  item.latitude || '0',
            longitude: item.longitude || '0',
            province:  item.province || ''
        }));
    }

    // Bugünün tarihini döndür
    function getToday() {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    // Varsayılan READ → bugünün verileri
    this.on('READ', 'SonDepremler', async (req) => {
        try {
            const today = getToday();
            return await fetchAfad(`${today}T00:00:00`, `${today}T23:59:59`, null);
        } catch (error) {
            req.reject(500, 'AFAD API hatası: ' + error.message);
        }
    });

    // Filtrelenmiş sorgu → tarih + il parametreli
    this.on('filterDepremler', async (req) => {
        try {
            const { start, end, province } = req.data;
            const today = getToday();
            const startStr = start ? `${start}T00:00:00` : `${today}T00:00:00`;
            const endStr   = end   ? `${end}T23:59:59`   : `${today}T23:59:59`;
            return await fetchAfad(startStr, endStr, province);
        } catch (error) {
            req.reject(500, 'AFAD API hatası: ' + error.message);
        }
    });
});