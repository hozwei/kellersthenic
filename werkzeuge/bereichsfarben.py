import sys
# Erzeugt die Farben der fünf Bereiche für web/stil.css aus den Grundwerten der CI (Fläche, Text, Akzent je hell und dunkel) und prüft
# die Kontraste (WCAG 1.4.3 und 1.4.11). Aufruf: python3 werkzeuge/bereichsfarben.py > block.css; Rückgabe 1, wenn ein Kontrast fehlt.
# Den Block in web/stil.css vor „* { box-sizing“ ersetzen.
CI = {  # Bereich: (paper hell, paper dunkel, ink hell, ink dunkel, tone hell, tone dunkel)
 'heute':       ('#F6F7F1','#18201E','#142F2B','#EEF5EB','#006C55','#92E9B9'),
 'training':    ('#E8ECF5','#131628','#191D3E','#F5F6FF','#4E42C8','#C0AFFF'),
 'uebungen':    ('#F3F6FA','#18232E','#132941','#EDF6FF','#1458AD','#88CAFF'),
 'fortschritt': ('#EDF9F9','#092529','#103B40','#ECFFFF','#007278','#53E3DC'),
 'profil':      ('#F5F2FA','#201C2B','#29213E','#FAF6FF','#644098','#CEB0FF'),
}
def rgb(h): h=h.lstrip('#'); return [int(h[i:i+2],16) for i in (0,2,4)]
def hx(c): return '#'+''.join(f'{round(v):02X}' for v in c)
def mix(a,b,p): A,B=rgb(a),rgb(b); return hx([A[i]*p+B[i]*(1-p) for i in range(3)])
def L(h):
    f=lambda c: c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4
    r,g,b=[v/255 for v in rgb(h)]; return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)
def K(a,b): x,y=sorted([L(a),L(b)],reverse=True); return (x+0.05)/(y+0.05)
import colorsys
def drehen(h, grad, hell=None, saett=None):
    r,g,b=[v/255 for v in rgb(h)]; H,Lh,S=colorsys.rgb_to_hls(r,g,b); H=(H+grad/360)%1
    if hell is not None: Lh=hell
    if saett is not None: S=saett
    return hx([v*255 for v in colorsys.hls_to_rgb(H,Lh,S)])
def rgba(h,a): r,g,b=rgb(h); return f'rgba({r}, {g}, {b}, {a})'
# Zweiter Ton für Verläufe je Bereich (Drehung des Farbtons): Heute zu Limette, Training zu Pink, Übungen zu Türkis, Fortschritt zu Grün, Profil zu Rosa
DREHUNG={'heute':-38,'training':32,'uebungen':-28,'fortschritt':-30,'profil':34}
# Gegenfarbe je Bereich (Kontrast aus dem Farbkreis): Fläche des Hauptknopfs mit Verlauf, dazu Text auf der Seite
KONTRAST={'heute':('#FF9A5C','#FF6F61'),'training':('#FFC94A','#FF9F43'),'uebungen':('#FFB347','#FF7F50'),'fortschritt':('#FF8FA3','#FFB36B'),'profil':('#D9F84A','#8EF26B')}
AUF_KONTRAST='#15121C'
def pfeil(farbe, d): return 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%23'+farbe[1:]+'\' stroke-width=\'2.2\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\''+d+'\'/%3E%3C/svg%3E")'
probleme=[]; css={'hell':[], 'dunkel':[]}
for name,(ph,pd,ih,idk,th,td) in CI.items():
    for modus,P,I,T in (('hell',ph,ih,th),('dunkel',pd,idk,td)):
        if modus=='hell': fl=mix('#FFFFFF',P,.7); feld=mix(I,fl,.035); rand=mix(I,P,.14)
        else: fl=mix(I,P,.05); feld=mix(I,P,.10); rand=mix(I,P,.16)
        leise=mix(I,P,.73)
        p=.30
        while min(K(mix(I,P,p),fl),K(mix(I,P,p),feld))<3.2: p+=.01
        stark=mix(I,P,p)
        soft=mix(T,fl,.14)
        # Verläufe: Hauptknopf vom Akzent zum gedrehten Ton (Text in Flächenfarbe, Kontrast an beiden Enden geprüft);
        # Tageskarte satt und dunkel in beiden Modi (heller Text), Schein oben auf der Seite
        T2=drehen(T,DREHUNG[name])
        while K(P,T2)<4.5: T2=mix(T2,T,.8)
        pd_,id_,td_=CI[name][1],CI[name][3],CI[name][5]
        # satt: Farbton des Akzents, tief und gesättigt (wie die Tageskarte im Konzept), zur Gegenseite der Drehung hin dunkler (Heute: Grün zu Petrol)
        h1=drehen(td_,0,hell=.29,saett=.62); h2=drehen(td_,-DREHUNG[name]*.7,hell=.15,saett=.7)
        while K(id_,h1)<4.5 or K(mix(id_,h1,.86),h1)<4.5: h1=mix(h1,pd_,.92)
        v_extra={'akzent2':T2,'panel':mix(T,P,.08),'soft':soft,'sek':mix(I,P,.075),'schein':rgba(T,.20 if modus=='dunkel' else .16),
                 'held1':h1,'held2':h2,'held-text':id_,'held-leise':mix(id_,h1,.86),'held-knopf':td_,'held-knopf2':drehen(td_,DREHUNG[name]),'held-knopf-text':pd_,
                 'funke':'#FFB067' if modus=='dunkel' else '#9A4508','funke-flaeche':'#F3B666'}
        v={'grund':P,'flaeche':fl,'feld':feld,'rand':rand,'rand-stark':stark,'text':I,'leise':leise,'akzent':T,'auf-akzent':P,'marke':T,'fokus':T,
           'lila2':soft,'ok-hg':soft,'ok-text':T if K(T,soft)>=4.5 else I,'ruhe-hg':feld,'kopf':P,'kopf-rand':rand,'kopf-text':mix(I,P,.85)}
        k1,k2=KONTRAST[name]; kt=k1
        while K(kt,P)<4.5 or K(kt,fl)<4.5 or K(kt,mix(T,P,.08))<4.5: kt=mix(kt,'#000000',.9) if modus=='hell' else mix(kt,'#FFFFFF',.9)
        v_extra.update({'kontrast':k1,'kontrast2':k2,'auf-kontrast':AUF_KONTRAST,'kontrast-text':kt})
        v.update(v_extra)
        for a,b,soll in [('auf-kontrast','kontrast',4.5),('auf-kontrast','kontrast2',4.5),('kontrast-text','grund',4.5),('kontrast-text','flaeche',4.5),('kontrast-text','panel',4.5),('auf-akzent','akzent2',4.5),('held-text','held1',4.5),('held-text','held2',4.5),('held-leise','held1',4.5),('held-knopf-text','held-knopf',4.5),('held-knopf-text','held-knopf2',4.5),('funke','grund',4.5),('funke','flaeche',4.5),('text','sek',4.5),('akzent','soft',3),('text','panel',7),]:
            k=K(v[a],v[b])
            if k<soll: probleme.append((name,modus,a,b,round(k,2)))
        for a,b,soll in [('text','flaeche',7),('leise','flaeche',4.5),('leise','feld',4.5),('leise','grund',4.5),('rand-stark','flaeche',3),('rand-stark','feld',3),('auf-akzent','akzent',4.5),('ok-text','ok-hg',4.5),('akzent','flaeche',3),('kopf-text','kopf',4.5)]:
            k=K(v[a],v[b])
            if k<soll: probleme.append((name,modus,a,b,round(k,2)))
        zeilen='; '.join(f'--{k}: {w}' for k,w in v.items())
        zeilen+=f"; --pfeil-runter: {pfeil(leise,'m6 9 6 6 6-6')}; --pfeil-hoch: {pfeil(leise,'m6 15 6-6 6 6')}"
        sel=f':root[data-bereich={name}]'+(', :root:not([data-bereich])' if name=='profil' else '')
        css[modus].append(f'{sel} {{ {zeilen}; }}')
        print(name,modus,'Karte/Seite %.2f'%K(fl,P),'Feld/Karte %.2f'%K(feld,fl),'stark %.2f'%min(K(stark,fl),K(stark,feld)),'leise/Feld %.2f'%K(leise,feld),'Knopf %.2f'%K(P,T),'Marke %.2f'%K(v['ok-text'],soft), file=sys.stderr)
print('Probleme:', probleme or 'keine', file=sys.stderr)
if probleme: sys.exit(1)
out='/* Bereichsfarben der CI (Heute grün, Training indigo, Übungen blau, Fortschritt türkis, Profil und Coach violett):\n   aus Fläche, Text und Akzent je Modus abgeleitet (Linie 14–16 % Text, gedämpft 73 %, sanfte Fläche 14 % Akzent; Rand bedienbarer\n   Elemente so stark, dass er mindestens 3,2:1 erreicht). Erzeugt mit werkzeuge/bereichsfarben.py. Der Bereich steht in data-bereich an <html>. */\n'
out+='\n'.join(css['hell'])+'\n@media (prefers-color-scheme: dark) {\n  '+'\n  '.join(css['dunkel'])+'\n}\n'
sys.stdout.write(out)
