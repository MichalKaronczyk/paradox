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
          Srodowisko do nauki przedmiotow scislych przez eksperymentowanie. Kazdy swiat to uklad rownan
          rozwiazywany numerycznie w czasie rzeczywistym. Mozesz zmieniac parametry, podejmowac decyzje,
          cofac czas i tworzyc alternatywne przebiegi tej samej sytuacji.
        </p>
        <p>
          <strong>Obliczenia nie korzystaja z AI.</strong> Model jezykowy wyjasnia wyniki i proponuje
          eksperymenty, ale kazda jego liczba jest sprawdzana wzgledem silnika, a kazdy eksperyment jest
          faktycznie przeliczany przed pokazaniem przewidywania.
        </p>

        <h3>Jak pracowac</h3>
        <ul>
          <li>Wybierz dziedzine i scenariusz na pasku gornym.</li>
          <li>Uruchom symulacje i obserwuj widok 3D, wykresy oraz pasek odczytow.</li>
          <li>Zmieniaj parametry w kolumnie lewej — skutek widac natychmiast.</li>
          <li>Gdy cos sie stanie, otworz dziennik i kliknij „wyjasnij” przy zdarzeniu.</li>
          <li>Chcesz sprawdzic wlasne zalozenie — otworz Lustro bledow.</li>
          <li>Zapisz eksperyment, zeby wrocic do niego pozniej albo przekazac komus plik.</li>
        </ul>

        <h3>Cofanie czasu i alternatywne rzeczywistosci</h3>
        <p>
          Oś czasu pod widokiem 3D przechowuje pelna historie. Klikniecie w sciezke cofa symulacje do
          wybranej chwili. Jesli po cofnieciu zmienisz cokolwiek albo wznowisz symulacje, PARADOX{' '}
          <strong>automatycznie utworzy nowa galaz</strong> — oryginalny przebieg zostaje nietkniety.
          Galezie mozna nakladac na wykresy przyciskiem „porownaj”.
        </p>

        <h3>Lustro bledow poznawczych</h3>
        <p>
          Wybierasz zalozenie, np. „prad zuzywa sie w obwodzie”. PARADOX uruchamia drugi przebieg tego samego
          silnika, w ktorym wylaczone jest dokladnie to prawo fizyki, ktore zalozenie narusza, i pokazuje,
          w ktorej chwili oba swiaty przestaja byc podobne. Roznica jest wynikiem matematyki, nie opinii.
        </p>

        <h3>Generator misji</h3>
        <p>
          Opisujesz zadanie zwyklym jezykiem, a system sklada z tego scenariusz — ale tylko z komponentow
          zatwierdzonych w danym swiecie i w ich dopuszczalnych zakresach. Panel generatora pokazuje, co
          zostalo rozpoznane i co walidator odrzucil.
        </p>

        <h3>Skroty klawiszowe</h3>
        <ul>
          <li><kbd>Spacja</kbd> — start i pauza</li>
          <li><kbd>Ctrl</kbd>+<kbd>→</kbd> — jeden krok do przodu</li>
          <li><kbd>Ctrl</kbd>+<kbd>←</kbd> — cofnij jedna ramke</li>
          <li><kbd>Ctrl</kbd>+<kbd>B</kbd> — nowa galaz czasu</li>
          <li><kbd>Ctrl</kbd>+<kbd>S</kbd> — zapis eksperymentu</li>
          <li><kbd>Ctrl</kbd>+<kbd>R</kbd> — reset scenariusza</li>
          <li><kbd>Ctrl</kbd>+<kbd>Enter</kbd> — wyslanie pytania do AI</li>
        </ul>

        <h3>Biezacy swiat: {engine.world.name}</h3>
        <p>{engine.world.summary}</p>
        <p className="dim">
          Dziedzina: {engine.world.discipline}. Krok calkowania: {engine.world.dt} s. Parametrow:{' '}
          {engine.world.params.length}. Metryk: {engine.world.metrics.length}. Akcji: {engine.world.actions.length}.
          Osi bledow poznawczych: {engine.world.misconceptions.length}.
        </p>

        <h3>Model obliczeniowy</h3>
        <p>
          {engine.world.id === 'mars'
            ? 'Uklad rownan rozniczkowych bilansu masy i energii, calkowany metoda Rungego-Kutty 4. rzedu. Cisnienia czastkowe z rownania Clapeyrona, fotosynteza limitowana zaleznoscia Michaelisa-Menten, rozdzial mocy wedlug priorytetow urzadzen.'
            : 'Zmodyfikowana analiza wezlowa (MNA) rozwiazywana w kazdym kroku czasowym. Elementy reaktancyjne w modelach towarzyszacych metody trapezow, elementy nieliniowe linearyzowane metoda Newtona-Raphsona z ograniczaniem napiecia na zlaczu.'}
        </p>
      </div>
    </div>
  );
}
