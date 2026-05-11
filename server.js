const cds = require('@sap/cds');
const axios = require('axios');
const path = require('path');

cds.on('bootstrap', app => {
    const express = require('express');
    app.use('/', express.static(path.join(__dirname, 'app', 'depremapp', 'webapp')));

    app.get('/api/depremler', async (req, res) => {
        try {
            const { start, end, province } = req.query;
            const now = new Date();
            const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
            const endStr = end || today;
            const startStr = start || endStr;
            const url = `https://servisnet.afad.gov.tr/apigateway/deprem/apiv2/event/filter?start=${startStr}T00:00:00&end=${endStr}T23:59:59&orderby=timedesc`;
            const response = await axios.get(url, {
                headers: { 'User-Agent': 'SAPApp/1.0', 'Accept': 'application/json' },
                timeout: 10000
            });
            let data = response.data || [];
            if (province && province !== 'ALL' && province !== '') {
                data = data.filter(item => item.location && item.location.toLowerCase().includes(province.toLowerCase()));
            }
            res.json({ value: data.map(item => ({
                eventID: item.eventID || Math.random().toString(36).substr(2,9),
                location: item.location || 'Bilinmeyen',
                magnitude: parseFloat(item.magnitude) || 0.0,
                depth: parseFloat(item.depth) || 0.0,
                date: item.date || new Date().toISOString(),
                latitude: item.latitude || '0',
                longitude: item.longitude || '0'
            }))});
        } catch (error) {
            console.error('API Error:', error.message);
            res.status(500).json({ error: error.message });
        }
    });
});

module.exports = cds.server;
