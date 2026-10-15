/** Instrukcja obslugi wbudowana w aplikacje. */

import React from 'react';
import { useApp } from '../store';

export function HelpPanel(): React.JSX.Element {
  const engine = useApp((s) => s.engine);

  return (
    <div className="scroll pad">
      <div className="prose">
        <h3>Czym jest PARADOX</h3>
        <p>
          Środowisko do nauki przedmiotów ścisłych przez eksperymentowanie. Każdy świat to układ równań
          rozwiazywany numerycznie w czasie rzeczywistym. Możesz zmieniac parametry, podejmowac decyzje,
          cofac czas i tworzyc alternatywne przebiegi tej samej sytuacji.
        </p>
        <p>
          <strong>Obliczenia nie korzystaja z AI.</strong> Model językowy wyjasnia wyniki i proponuje
          eksperymenty, ale każda jego liczba jest sprawdzana względem silnika, a każdy eksperyment jest
          faktycznie przeliczany przed pokazaniem przewidywania.
        </p>

        <h3>Jak pracowac</h3>
        <ul>
          <li>Wybierz dziedzine i scenariusz na pasku gornym.</li>
          <li>Uruchom symulacje i obserwuj widok 3D, wykresy oraz pasek odczytow.</li>
          <li>Zmieniaj parametry w kolumnie lewej — skutek widac natychmiast.</li>
          <li>Gdy cos się stanie, otwórz dziennik i kliknij „wyjaśnij” przy zdarzeniu.</li>
          <li>Chcesz sprawdzić wlasne założenie — otwórz Lustro błędów.</li>
          <li>Zapisz eksperyment, żeby wrocic do niego później albo przekazac komus plik.</li>
        </ul>

        <h3>Cofanie czasu i alternatywne rzeczywistości</h3>
        <p>
          Oś czasu pod widokiem 3D przechowuje pełna historię. Kliknięcie w ścieżkę cofa symulacje do
          wybranej chwili. Jeśli po cofnięciu zmienisz cokolwiek albo wznowisz symulacje, PARADOX{' '}
          <strong>automatycznie utworzy nowa gałąź</strong> — oryginalny przebieg zostaje nietknięty.
          Gałęzie można nakladac na wykresy przyciskiem „porównaj”.
        </p>

        <h3>Lustro błędów poznawczych</h3>
        <p>
          Wybierasz założenie, np. „prąd zużywa się w obwodzie”. PARADOX uruchamia drugi przebieg tego samego
          silnika, w którym wyłączone jest dokładnie to prawo fizyki, które założenie narusza, i pokazuje,
          w której chwili oba światy przestaja być podobne. Różnica jest wynikiem matematyki, nie opinii.
        </p>

        <h3>Generator misji</h3>
        <p>
          Opisujesz zadanie zwyklym jezykiem, a system sklada z tego scenariusz — ale tylko z komponentów
          zatwierdzonych w danym świecie i w ich dopuszczalnych zakresach. Panel generatora pokazuje, co
          zostalo rozpoznane i co walidator odrzucil.
        </p>

        <h3>Skroty klawiszowe</h3>
        <ul>
          <li><kbd>Spacja</kbd> — start i pauza</li>
          <li><kbd>Ctrl</kbd>+<kbd>→</kbd> — jeden krok do przodu</li>
          <li><kbd>Ctrl</kbd>+<kbd>←</kbd> — cofnij jedna ramkę</li>
          <li><kbd>Ctrl</kbd>+<kbd>B</kbd> — nowa gałąź czasu</li>
          <li><kbd>Ctrl</kbd>+<kbd>S</kbd> — zapis eksperymentu</li>
          <li><kbd>Ctrl</kbd>+<kbd>R</kbd> — reset scenariusza</li>
          <li><kbd>Ctrl</kbd>+<kbd>Enter</kbd> — wyslanie pytania do AI</li>
        </ul>

        <h3>Bieżący świat: {engine.world.name}</h3>
        <p>{engine.world.summary}</p>
        <p className="dim">
          Dziedzina: {engine.world.discipline}. Krok całkowania: {engine.world.dt} s. Parametrów:{' '}
          {engine.world.params.length}. Metryk: {engine.world.metrics.length}. Akcji: {engine.world.actions.length}.
          Osi błędów poznawczych: {engine.world.misconceptions.length}.
        </p>

        <h3>Model obliczeniowy</h3>
        <p>
          {engine.world.id === 'mars'
            ? 'Układ równań różniczkowych bilansu masy i energii, całkowany metoda Rungego-Kutty 4. rzędu. Ciśnienia cząstkowe z równania Clapeyrona, fotosynteza limitowana zależnością Michaelisa-Menten, rozdział mocy według priorytetow urządzeń.'
            : 'Zmodyfikowana analiza węzłowa (MNA) rozwiązywana w każdym kroku czasowym. Elementy reaktancyjne w modelach towarzyszacych metody trapezów, elementy nieliniowe linearyzowane metoda Newtona-Raphsona z ograniczaniem napięcia na złączu.'}
        </p>
      </div>
    </div>
  );
}
